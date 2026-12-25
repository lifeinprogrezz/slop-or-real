// Is there any size that pays the fixed cost and does not dilute the pool away?
//
// Monthly income of own capital l in a pool whose active range holds L of other people:
//   income(l) = l * ( f * L / (L + l) + o )
// f = fee rate at a very small size. o = everything that does NOT dilute: price and range loss, swaps, hedge.
// Fees dilute with size and the loss does not, so with o < 0 a best size exists: L * (sqrt(f / -o) - 1).
import { z } from "zod";

const num = z.number().finite();
export const capitalCheckInput = z.object({
  fixed_monthly_usd: num.min(0).describe("Server, data feeds and other costs that do not depend on size"),
  fee_rate_month_pct: num.min(0).max(100_000).describe("Fee income a month, percent of capital, at a very small size"),
  other_rate_month_pct: num.min(-100_000).max(100_000).default(0)
    .describe("Everything that does not dilute, percent of capital a month: price and range loss, swaps, hedge. Usually negative"),
  pool_active_liquidity_usd: num.positive().optional().describe("Capital of OTHER people inside the active range. Not the pool TVL"),
  capital_usd: num.positive().optional(),
  max_fixed_cost_share: num.gt(0).max(1).default(0.25).describe("Largest accepted fixed cost, as a share of the income before it"),
  max_own_share: num.gt(0).lt(1).default(0.1),
  risk_cap_usd: num.positive().optional(),
  inventory_usd: num.min(0).default(0).describe("Money that must sit idle beside the position: stock and cash legs, hedge margin"),
});
export type CapitalCheckInput = z.input<typeof capitalCheckInput>;

const r2 = (x: number | null) => (x === null ? null : Math.round(x * 100) / 100);

export function capitalCheck(raw: CapitalCheckInput) {
  const i = capitalCheckInput.parse(raw);
  const f = i.fee_rate_month_pct / 100, o = i.other_rate_month_pct / 100, L = i.pool_active_liquidity_usd ?? null;
  const income = (l: number) => l * ((L === null ? f : (f * L) / (L + l)) + o);

  /** Sizes where income = target. [low, high]: high is null when a larger size always pays. null: never. */
  function range(target: number): [number, number | null] | null {
    if (L === null) return f + o > 0 ? [target / (f + o), null] : null;
    // o*l^2 + (f*L + o*L - target)*l - target*L = 0
    const b = f * L + o * L - target, c = -target * L;
    if (o === 0) return b > 0 ? [-c / b, null] : null;
    const disc = b * b - 4 * o * c;
    if (o > 0) return [(-b + Math.sqrt(disc)) / (2 * o), null];
    if (disc < 0 || b <= 0) return null;
    return [(-b + Math.sqrt(disc)) / (2 * o), (-b - Math.sqrt(disc)) / (2 * o)];
  }

  const breakEven = range(i.fixed_monthly_usd);
  const comfortable = range(i.fixed_monthly_usd / i.max_fixed_cost_share);
  const best = L !== null && o < 0 && f > -o ? L * (Math.sqrt(f / -o) - 1) : null;
  const limits: { name: string; usd: number }[] = [];
  if (L !== null) limits.push({ name: "max_own_share", usd: (L * i.max_own_share) / (1 - i.max_own_share) });
  if (i.risk_cap_usd !== undefined) limits.push({ name: "risk_cap", usd: Math.max(0, i.risk_cap_usd - i.inventory_usd) });
  if (comfortable && comfortable[1] !== null) limits.push({ name: "dilution", usd: comfortable[1] });
  limits.sort((a, b) => a.usd - b.usd);
  const ceiling = limits[0] ?? null;

  let corridor: { min_usd: number; max_usd: number | null } | null = null;
  let reason: string;
  if (f + o <= 0) reason = "The rate before the fixed cost is 0 or negative. No size repairs that.";
  else if (!breakEven) reason = "No size pays the fixed cost: dilution takes the fees before the size is large enough.";
  else if (!comfortable) reason = `Some sizes break even, but none keeps the fixed cost under ${i.max_fixed_cost_share * 100} % of the income.`;
  else if (ceiling && ceiling.usd <= 0) reason = "The idle inventory already uses the whole risk cap. No money is left for the position.";
  else if (ceiling && ceiling.usd < comfortable[0]) reason = `The smallest size that pays is above the limit "${ceiling.name}".`;
  else {
    corridor = { min_usd: r2(comfortable[0])!, max_usd: ceiling ? r2(ceiling.usd) : null };
    reason = ceiling ? `The upper limit is "${ceiling.name}".` : "No upper limit was given. Real pools have one: pass pool_active_liquidity_usd.";
  }
  const row = (l: number) => ({
    position_usd: r2(l)!, total_with_inventory_usd: r2(l + i.inventory_usd)!, own_share_pct: L === null ? null : r2((100 * l) / (L + l)),
    income_before_fixed_usd_month: r2(income(l))!, net_usd_month: r2(income(l) - i.fixed_monthly_usd)!,
    net_pct_month_on_total: r2((100 * (income(l) - i.fixed_monthly_usd)) / (l + i.inventory_usd)),
  });
  const sizes = [i.capital_usd, breakEven?.[0], comfortable?.[0], ceiling?.usd, best ?? undefined]
    .filter((x): x is number => x !== undefined && Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  return {
    kind: "estimate" as const,
    corridor, reason, binding_limit: ceiling?.name ?? null,
    break_even_position_usd: r2(breakEven?.[0] ?? null),
    largest_position_that_breaks_even_usd: r2(breakEven?.[1] ?? null),
    best_position_for_usd_month: r2(best),
    your_size: i.capital_usd === undefined ? null : row(i.capital_usd),
    sizes: [...new Set(sizes)].map(row),
    assumptions: [
      "Fees fall by L / (L + own). Price and range loss, swaps and hedge do not fall. Both rates stay the same all month.",
      L === null ? "No active liquidity was given, so no dilution is in the numbers. They are too good for any real pool." :
        "The other liquidity stays constant. In bursty pools it grows when the fees come, so the real share is smaller.",
      "This is arithmetic on your rates, not a check of them. Run stress_test on the rates first.",
    ],
  };
}
