import { test } from "node:test";
import assert from "node:assert/strict";
import { capitalCheck } from "../src/core/capital_check.ts";
import { auditTest } from "../src/core/audit_test.ts";
import { expectedMaxSharpe, minTrackRecord, normalCdf, normalInv, psr } from "../src/core/stats.ts";
const near = (a: number, b: number, tol = 1e-4) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);

test("normal curve against table values", () => {
  near(normalCdf(1.959963985), 0.975, 1e-9); near(normalCdf(-3.090232306), 0.001, 1e-10); near(normalCdf(5), 1 - 2.866516e-7, 1e-12);
  near(normalInv(0.975), 1.959963985, 1e-8); near(normalInv(0.9999), 3.719016485, 1e-7); near(normalInv(0.01), -2.326347874, 1e-8);
});
test("golden values of the reference Python script (Bailey and López de Prado)", () => {
  near(psr(0.0523, 730), 0.920898); near(minTrackRecord(0.0523), 991.477674, 0.06);
  near(expectedMaxSharpe(12, 0.0004), 0.033296); near(psr(0.08, 1500, -0.5, 8, expectedMaxSharpe(12, 0.0004)), 0.961104);
  near(expectedMaxSharpe(396, 0.0004), 0.059634); near(psr(0.08, 1500, -0.5, 8, expectedMaxSharpe(396, 0.0004)), 0.779069);
});
test("capital: no dilution", () => {
  // 5 % a month, 70 USD fixed: break-even 70 / 0.05 = 1,400. Fixed cost at 25 % of income: 280 / 0.05 = 5,600.
  const r = capitalCheck({ fixed_monthly_usd: 70, fee_rate_month_pct: 5 });
  assert.equal(r.break_even_position_usd, 1400); assert.deepEqual(r.corridor, { min_usd: 5600, max_usd: null });
});
test("capital: fees dilute, the loss does not", () => {
  // f 20 %, o -5 %, L 10,000. Best size L*(sqrt(4)-1) = 10,000: income 10,000*(0.20*0.5-0.05) = 500.
  const r = capitalCheck({ fixed_monthly_usd: 100, fee_rate_month_pct: 20, other_rate_month_pct: -5, pool_active_liquidity_usd: 10_000, capital_usd: 10_000, max_own_share: 0.5 });
  assert.equal(r.best_position_for_usd_month, 10_000); assert.equal(r.your_size!.income_before_fixed_usd_month, 500); assert.equal(r.your_size!.net_usd_month, 400);
  // break-even: -0.05 l^2 + (2000-500-100) l - 1,000,000 = 0 -> l = 14,000 -+ sqrt(196e6 - 20e6) = 733.50 and 27,266.50
  near(r.break_even_position_usd!, 733.5, 0.01); near(r.largest_position_that_breaks_even_usd!, 27266.5, 0.01);
});
test("capital: a floor above the ceiling gives no corridor", () => {
  // 10 % own share of 5,000 = 555.56. The floor without dilution is already 5,600.
  const r = capitalCheck({ fixed_monthly_usd: 70, fee_rate_month_pct: 5, pool_active_liquidity_usd: 5000 });
  assert.equal(r.corridor, null);
  assert.equal(capitalCheck({ fixed_monthly_usd: 70, fee_rate_month_pct: 3, other_rate_month_pct: -4 }).corridor, null);
});
test("capital: random inputs, the roots solve the income equation and lie inside the limits", () => {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 2000; k++) {
    const L = 1000 + rnd() * 1e6, f = rnd() * 60, o = -rnd() * 40 + 5, F = rnd() * 200 + 1;
    const r = capitalCheck({ fixed_monthly_usd: F, fee_rate_month_pct: f, other_rate_month_pct: o, pool_active_liquidity_usd: L });
    const inc = (l: number) => l * ((f / 100) * L / (L + l) + o / 100);
    if (r.break_even_position_usd !== null) near(inc(r.break_even_position_usd), F, 0.02);
    if (r.corridor) assert.ok(r.corridor.max_usd === null || r.corridor.min_usd <= r.corridor.max_usd + 0.01);
    if (r.break_even_position_usd === null) for (const l of [L / 100, L / 10, L, 5 * L]) assert.ok(inc(l) < F + 1e-9);
  }
});
test("audit: one week with no edge passes a 2 % a month bar in 44 % of cases", () => {
  // Weekly sd 14 % a month: 14/4.345 = 3.222 % a week on the monthly scale of the bar 2/4.345 = 0.4603. P(Z > 0.1429) = 0.4432
  const r = auditTest({ mean: 0.5, sd: 14, n_periods: 2, hurdle_per_period: 2, trials_direct: 1, rule_fixed_before_data: true, data_seen_before: false });
  near(r.numbers!.zero_edge_rule_passes_hurdle_prob, 1 - normalCdf((2 * Math.SQRT2) / 14)); assert.equal(r.verdict, "below_hurdle");
});
test("audit: the best of many rules with no edge looks good, checked by simulation", () => {
  let s = 11; const u = () => (s = (s * 48271) % 2147483647) / 2147483647; const g = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
  const N = 20, T = 30; let hits = 0; const runs = 4000;
  for (let k = 0; k < runs; k++) { let best = -Infinity; for (let j = 0; j < N; j++) best = Math.max(best, g() / Math.sqrt(T)); if (best > 0.4) hits++; }
  const r = auditTest({ mean: 0.4, sd: 1, n_periods: T, trials_direct: N, rule_fixed_before_data: true, data_seen_before: false });
  near(r.numbers!.best_of_all_trials_does_this_well_prob, hits / runs, 0.025);
});
test("audit: verdicts", () => {
  const ok = { trials_direct: 1, rule_fixed_before_data: true, data_seen_before: false };
  assert.equal(auditTest({ mean: 0.1, sd: 1, n_periods: 1000, ...ok }).verdict, "survives_these_checks");
  assert.equal(auditTest({ mean: 0.1, sd: 1, n_periods: 1000, ...ok, data_seen_before: true }).verdict, "cannot_tell");
  assert.equal(auditTest({ mean: 0.1, sd: 1, n_periods: 200, ...ok, trials_direct: 396 }).verdict, "likely_luck");
  assert.equal(auditTest({ mean: 1, sd: 0, n_periods: 50, ...ok }).verdict, "cannot_tell");
  const conc = auditTest({ mean: 0.1, sd: 1, n_periods: 1000, ...ok, best_item_profit_share: 1.28, n_trades: 6 });
  assert.deepEqual(conc.defects.map((d) => d.id), ["one_item", "few_trades"]); assert.equal(conc.verdict, "cannot_tell");
  assert.throws(() => auditTest({ ...ok })); assert.throws(() => auditTest({ returns: [1, NaN, 2], ...ok }));
});
