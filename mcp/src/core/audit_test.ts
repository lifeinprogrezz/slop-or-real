// Can this result be luck, and what must be fixed before the next test?
import { z } from "zod";
import { expectedMaxSharpe, minTrackRecord, moments, normalCdf, psr, safeShape } from "./stats.ts";

const num = z.number().finite();
export const auditTestInput = z.object({
  returns: z.array(num).min(3).max(10_000).optional().describe("Result of each period (day, week), in one unit. Or give mean, sd and n_periods"),
  mean: num.optional(), sd: num.min(0).optional(), n_periods: z.number().int().min(2).max(1_000_000).optional(),
  skew: num.default(0), kurtosis: num.min(1).default(3).describe("Raw kurtosis: normal = 3"),
  trials_direct: z.number().int().min(1).max(10_000_000).describe("Every variant that you ran, the dropped ones too"),
  trials_inherited: z.number().int().min(0).max(10_000_000).default(0).describe("Variants of the search that gave you this idea, pool or wallet"),
  trial_sharpe_variance: num.positive().optional().describe("Variance of the per-period Sharpe over your trials"),
  hurdle_per_period: num.default(0),
  best_item_profit_share: num.min(0).optional().describe("Profit of the best pool, ticker or day, divided by the total profit"),
  n_trades: z.number().int().min(0).optional(),
  rule_fixed_before_data: z.boolean(), data_seen_before: z.boolean(),
});
export type AuditTestInput = z.input<typeof auditTestInput>;

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const bestOf = (p: number, n: number) => -Math.expm1(n * Math.log1p(-Math.min(p, 1 - 1e-16)));

export function auditTest(raw: AuditTestInput) {
  const i = auditTestInput.parse(raw);
  let m: { mean: number; sd: number; skew: number; kurtosis: number }, n: number;
  if (i.returns) { m = moments(i.returns); n = i.returns.length; }
  else if (i.mean !== undefined && i.sd !== undefined && i.n_periods !== undefined) { m = { mean: i.mean, sd: i.sd, skew: i.skew, kurtosis: i.kurtosis }; n = i.n_periods; }
  else throw new Error("Give returns, or mean, sd and n_periods");
  const trials = i.trials_direct + i.trials_inherited, h = i.hurdle_per_period;

  const defects: { id: string; text: string }[] = [];
  const add = (id: string, text: string) => defects.push({ id, text });
  if (!i.rule_fixed_before_data) add("rule_not_fixed", "The rule was not fixed before the data. Treat this result as an idea, not as a test.");
  if (i.data_seen_before) add("data_seen", "Someone read this data before the test. Repeat the frozen rule on data that nobody has read.");
  if (i.best_item_profit_share !== undefined && i.best_item_profit_share >= 1) add("one_item", "Without the best item the result is 0 or a loss.");
  else if (i.best_item_profit_share !== undefined && i.best_item_profit_share > 0.5) add("concentrated", "One item made more than half of the profit.");
  if (i.n_trades !== undefined && i.n_trades < 30) add("few_trades", `${i.n_trades} trades. Under about 30, one trade can decide the sign.`);

  const base = { kind: "estimate" as const, n_periods: n, trials_total: trials };
  const template = [
    `Pass: mean result above ${h} a period, after all costs, over a new window of the length below.`,
    "Pass also needs: a result above 0 without the best pool, ticker and day.",
    "Fail: any condition above is false at the end. No extension, no new variant.",
    "Stop early: a data gap or a broken input. Then the result is void, not a pass.",
    `Trials: write ${trials} now and add 1 for each new variant.`,
    "Truncation check: cut the data after day t. The decision for day t must not change.",
    "Commit this text before the window opens.",
  ];
  if (!(m.sd > 0)) {
    return { ...base, verdict: "cannot_tell" as const, why: "The results do not vary, so luck cannot be measured.", numbers: null, defects, rule_template: template, not_checked: NOT_CHECKED };
  }
  const sr = (m.mean - h) / m.sd;
  const variance = i.trial_sharpe_variance ?? 1 / (n - 1);
  const shape = safeShape(sr, n, m.skew, m.kurtosis);
  const dsr = psr(sr, n, shape.skew, shape.kurtosis, expectedMaxSharpe(trials, variance));
  const need = minTrackRecord(sr, shape.skew, shape.kurtosis);
  const se = m.sd / Math.sqrt(n);
  const passOne = 1 - normalCdf(h / se), asGood = 1 - normalCdf((m.mean - h) / se);
  if (n < need) add("short_sample", Number.isFinite(need) ? `${n} periods. This Sharpe needs about ${Math.ceil(need)} to be told from 0 at 95 %, before the trials count.` : "The mean is not above the hurdle.");
  if (Number.isFinite(need)) template.push(`Window: ${Math.ceil(need)} periods or more. A shorter window can only reject the idea.`);

  const hard = defects.some((d) => d.id === "rule_not_fixed" || d.id === "data_seen" || d.id === "one_item");
  const verdict = sr <= 0 ? "below_hurdle" as const : dsr < 0.5 ? "likely_luck" as const : dsr >= 0.95 && defects.length === 0 ? "survives_these_checks" as const : "cannot_tell" as const;
  const why = {
    below_hurdle: "The mean result does not reach the hurdle.",
    likely_luck: `The best of ${trials} rules with no edge is expected to look at least this good.`,
    survives_these_checks: "The sample is long enough for this number of trials. That is not proof of an edge: read not_checked.",
    cannot_tell: hard ? "A defect of the test makes the numbers unusable as proof." : "The sample cannot tell an edge from luck.",
  }[verdict];
  return {
    ...base, verdict, why,
    numbers: {
      sharpe_per_period: r4(sr), chance_edge_is_real_one_trial_psr: r4(psr(sr, n, shape.skew, shape.kurtosis)), after_all_trials_dsr: r4(dsr),
      min_track_record_periods: Number.isFinite(need) ? Math.ceil(need) : null,
      zero_edge_rule_passes_hurdle_prob: r4(passOne), best_of_all_trials_passes_hurdle_prob: r4(bestOf(passOne, trials)),
      zero_edge_rule_does_this_well_prob: r4(asGood), best_of_all_trials_does_this_well_prob: r4(bestOf(asGood, trials)),
    },
    defects, rule_template: template,
    assumptions: [
      "No edge means a true mean equal to the hurdle. Only the two passes_hurdle numbers use a true mean of 0.",
      "Periods are independent and the pass probabilities use a normal curve. LP results have fat tails and overlap, so the real chance of luck is higher.",
      i.trial_sharpe_variance === undefined ? "The spread of your trials was not given: 1 / (n - 1) is used, the value for rules with no edge." : "The trial variance is yours.",
      "Trials count as independent. Similar variants count for less, hidden ones for more.",
    ],
    not_checked: NOT_CHECKED,
  };
}
const NOT_CHECKED = ["costs and real fills", "look-ahead inside the data", "another market regime", "whether the trial count is honest"];
