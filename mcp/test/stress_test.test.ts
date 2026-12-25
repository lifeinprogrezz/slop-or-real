// Expected values are computed by hand in the comments, from the published gap numbers.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stressTest, stressTestInput, stressTestText } from '../src/core/stress_test.ts';
import type { StressTestResult } from '../src/core/types.ts';
import { wordCount } from '../src/core/text.ts';

const near = (got: number | undefined, want: number, tol = 0.011) =>
  assert.ok(got !== undefined && Math.abs(got - want) <= tol, `got ${got}, want ${want}`);
const run = (o: Record<string, unknown>): StressTestResult => stressTest(o as never);
const line = (r: StressTestResult, id: string) => r.lines.find((l) => l.id === id);

const orca = {
  venue: 'Orca', style: 'recentering', capital_usd: 4_000, period_days: 7,
  gross_fees_usd: 300, price_and_range_pnl_usd: -150, costs_usd: 20,
};

test('hourly snapshot, short holds: 300 × (0.436 − 1) = −169.2 and 300 × (0.978 − 1) = −6.6', () => {
  const r = run({ ...orca, liquidity_source: 'hourly_snapshot', median_hold_minutes: 30, counts_swap_cost: true });
  assert.equal(r.claimed_net_usd, 130);
  assert.equal(r.status, 'measured');
  const l = line(r, 'hourly-liquidity-under-1h');
  near(l?.effect_usd.low, -169.2);
  near(l?.effect_usd.high, -6.6);
  assert.equal(l?.kind, 'measured');
  near(r.net_after_lines_usd?.low, -39.2);
  near(r.net_after_lines_usd?.high, 123.4);
  assert.deepEqual(r.sign_flips.map((f) => [f.line_id, f.reach]), [
    ['hourly-liquidity-under-1h', 'part_of_range'],
  ]);
});

test('hourly snapshot: the factor follows the hold time', () => {
  const base = { ...orca, liquidity_source: 'hourly_snapshot', counts_swap_cost: true };
  // 8 hours or more: 300 × (0.520 − 1) = −144; 300 × (1.042 − 1) = +12.6
  const long = line(run({ ...base, median_hold_minutes: 600 }), 'hourly-liquidity-8h-or-more');
  near(long?.effect_usd.low, -144);
  near(long?.effect_usd.high, 12.6);
  // No hold time, or 1 to 8 hours (not published apart): 300 × (0.516 − 1) = −145.2; 300 × (0.988 − 1) = −3.6
  for (const extra of [{}, { median_hold_minutes: 120 }]) {
    const any = line(run({ ...base, ...extra }), 'hourly-liquidity-any-hold');
    near(any?.effect_usd.low, -145.2);
    near(any?.effect_usd.high, -3.6);
  }
});

test('missing swap line with your own cost: 20 × 0.5 × 10,000 × 10 bps = 100', () => {
  const r = run({ ...orca, capital_usd: 10_000, counts_swap_cost: false, recentres: 20, swap_cost_bps: 10, liquidity_source: 'every_swap' });
  const l = line(r, 'missing-swap-cost');
  near(l?.effect_usd.low, -100);
  near(l?.effect_usd.high, -100);
  near(r.net_after_lines_usd?.low, 30);
  assert.equal(r.sign_flips.length, 0);
});

test('missing swap line without a cost: the measured quartiles 6.6 and 77.5 bps', () => {
  // 10 × 0.5 × 2,000 = 10,000 USD swapped. × 6.6 bps = 6.60. × 77.5 bps = 77.50.
  const r = run({ ...orca, capital_usd: 2_000, counts_swap_cost: false, recentres: 10 });
  const l = line(r, 'missing-swap-cost');
  near(l?.effect_usd.low, -77.5);
  near(l?.effect_usd.high, -6.6);
  assert.equal(l?.kind, 'measured');
});

test('swap cost already counted: no swap line', () => {
  const r = run({ ...orca, counts_swap_cost: true, recentres: 10, swap_cost_bps: 30 });
  assert.equal(line(r, 'missing-swap-cost'), undefined);
});

test('missing swap line, unknown number of re-centres: no number is invented', () => {
  const r = run({ ...orca, counts_swap_cost: false });
  assert.equal(line(r, 'missing-swap-cost'), undefined);
  // 130 ÷ (0.5 × 4,000 × 25.5 bps = 5.10) = 25.49, so the claim is gone after 26 re-centres.
  assert.ok(r.unchecked.some((u) => u.id === 'missing-swap-cost' && u.text.includes('26 re-centres')));
});

test('stock hedge marked at the pool price, static: −2.10 % and −0.47 % of capital a week', () => {
  // 1,000 USD × 2 weeks: −42.0 and −9.4. Claimed 100 − 60 − 10 = 30.
  const r = run({
    venue: 'raydium', style: 'perp_hedged', capital_usd: 1_000, period_days: 14, gross_fees_usd: 100,
    price_and_range_pnl_usd: -60, costs_usd: 10, hedge_mark: 'pool', asset_class: 'tokenized_stock',
  });
  const l = line(r, 'hedge-pool-mark-static');
  near(l?.effect_usd.low, -42);
  near(l?.effect_usd.high, -9.4);
  near(r.net_after_lines_usd?.low, -12);
  near(r.net_after_lines_usd?.high, 20.6);
});

test('stock hedge marked at the pool price, re-centring: −7.73 % and −2.88 % a week, a full flip', () => {
  // 1,000 USD × 1 week: −77.3 and −28.8. Claimed 20.
  const r = run({
    venue: 'raydium', style: 'recentering', capital_usd: 1_000, period_days: 7, gross_fees_usd: 80,
    price_and_range_pnl_usd: -50, costs_usd: 10, hedge_mark: 'pool', asset_class: 'tokenized_stock', counts_swap_cost: true,
  });
  near(line(r, 'hedge-pool-mark-recentring')?.effect_usd.low, -77.3);
  near(line(r, 'hedge-pool-mark-recentring')?.effect_usd.high, -28.8);
  assert.equal(r.sign_flips[0]?.reach, 'whole_range');
});

test('pool-marked hedge on crypto or on an unknown asset is never a measured haircut', () => {
  const base = {
    venue: 'orca', style: 'perp_hedged', capital_usd: 1_000, period_days: 7, gross_fees_usd: 80,
    price_and_range_pnl_usd: -50, costs_usd: 10, hedge_mark: 'pool',
  };
  const crypto = run({ ...base, asset_class: 'crypto' });
  assert.equal(crypto.status, 'no_evidence');
  assert.equal(crypto.net_after_lines_usd, null);
  assert.ok(crypto.unchecked.some((u) => u.id === 'hedge-pool-mark'));
  assert.equal(crypto.scenarios.some((s) => s.id.startsWith('hedge-pool-mark')), false);
  const unknown = run(base);
  assert.equal(unknown.net_after_lines_usd, null);
  assert.ok(unknown.scenarios.some((s) => s.id === 'hedge-pool-mark-static' && s.kind === 'scenario'));
});

test('token transfer fee: 300 bps × 1,000 USD = 30, times 0.5 to 1.5 for each open and close', () => {
  const base = {
    venue: 'raydium', style: 'static_range', capital_usd: 1_000, period_days: 7, gross_fees_usd: 100,
    price_and_range_pnl_usd: -20, costs_usd: 0, token_transfer_fee_bps: 300,
  };
  near(line(run(base), 'token-transfer-fee')?.effect_usd.low, -45);
  near(line(run(base), 'token-transfer-fee')?.effect_usd.high, -15);
  // Two re-centres add two more open-and-close cycles: 3 × (15 to 45).
  const three = line(run({ ...base, style: 'recentering', recentres: 2, counts_swap_cost: true }), 'token-transfer-fee');
  near(three?.effect_usd.low, -135);
  near(three?.effect_usd.high, -45);
});

test('fixed cost: 30.4375 USD a month for 7 days is 7.00', () => {
  const r = run({ ...orca, fixed_monthly_usd: 30.4375, counts_swap_cost: true });
  near(line(r, 'fixed-monthly-cost')?.effect_usd.low, -7);
  assert.equal(r.status, 'arithmetic_only');
});

test('lines add and never multiply', () => {
  const r = run({ ...orca, liquidity_source: 'hourly_snapshot', median_hold_minutes: 30, counts_swap_cost: false, recentres: 20, swap_cost_bps: 10, fixed_monthly_usd: 30.4375 });
  // swaps: 20 × 0.5 × 4,000 × 10 bps = 40. 130 − 169.2 − 40 − 7 = −86.2 and 130 − 6.6 − 40 − 7 = 76.4
  near(r.net_after_lines_usd?.low, -86.2);
  near(r.net_after_lines_usd?.high, 76.4);
  assert.ok(r.sign_flips.some((f) => f.line_id === 'all_lines'));
});

test('EVM pool gets no Solana haircut', () => {
  const r = run({ ...orca, venue: 'Uniswap v3 on Base', liquidity_source: 'hourly_snapshot', counts_swap_cost: false, recentres: 5 });
  assert.equal(r.venue_family, 'out_of_scope');
  assert.equal(r.status, 'no_evidence');
  assert.equal(r.lines.length, 0);
  assert.equal(r.net_after_lines_usd, null);
  assert.ok(r.next_checks.length > 0);
});

test('EVM pool: your own omitted cost is arithmetic, not evidence', () => {
  const r = run({ ...orca, venue: 'pancakeswap', counts_swap_cost: false, recentres: 20, swap_cost_bps: 10 });
  assert.equal(r.status, 'arithmetic_only');
  assert.ok(r.lines.every((l) => l.kind === 'estimate'));
  assert.match(stressTestText(r), /No measured gap covers this venue/);
});

test('Meteora gets no hourly factor and no one-bin factor: the sign is not clear', () => {
  const r = run({ ...orca, venue: 'Meteora DLMM', liquidity_source: 'hourly_snapshot', counts_swap_cost: true });
  assert.equal(r.venue_family, 'solana_dlmm');
  assert.equal(r.lines.length, 0);
  assert.equal(r.status, 'no_evidence');
  const u = r.unchecked.find((x) => x.id === 'dlmm-one-bin-fill');
  assert.match(u?.text ?? '', /0\.407/);
  assert.match(u?.text ?? '', /1\.43/);
});

test('a crowd is a scenario and stays out of the net', () => {
  const r = run({ ...orca, liquidity_source: 'every_swap', counts_swap_cost: true });
  // 300 × (1 ÷ 1.25 − 1) = −60, so 130 → 70. 300 × (1 ÷ 2 − 1) = −150, so 130 → −20.
  near(r.scenarios.find((x) => x.id === 'crowd-liquidity-x1.25')?.net_usd.low, 70);
  near(r.scenarios.find((x) => x.id === 'crowd-liquidity-x2')?.net_usd.low, -20);
  assert.ok(r.scenarios.every((x) => x.kind === 'scenario'));
  assert.ok(r.lines.every((l) => (l.kind as string) !== 'scenario'));
  assert.equal(r.net_after_lines_usd, null);
});

test('unknown liquidity source becomes a condition, not a haircut', () => {
  const r = run({ ...orca, counts_swap_cost: true });
  assert.equal(r.lines.length, 0);
  assert.ok(r.scenarios.some((s) => s.id === 'hourly-liquidity-any-hold'));
});

test('arbitrage: the fill fraction is a scenario because no fill was observed', () => {
  // Gross 100, f = 0.5. Kept at f = 1: 0.14 to 0.17. Lost: 0.5 × 0.86 = 43 and 0.5 × 0.83 = 41.5.
  const r = run({
    venue: 'broker vs Solana', style: 'cross_venue_arb', capital_usd: 5_000, period_days: 2, gross_fees_usd: 100,
    price_and_range_pnl_usd: 0, costs_usd: 10, fill_fraction: 0.5,
  });
  const s = r.scenarios.find((x) => x.id === 'arb-guaranteed-price');
  near(s?.effect_usd.low, -43);
  near(s?.effect_usd.high, -41.5);
  assert.equal(r.net_after_lines_usd, null);
  assert.ok(r.unchecked.some((u) => u.id === 'arb-delay'));
});

test('a gain from price is called direction', () => {
  const r = run({ ...orca, price_and_range_pnl_usd: 40, counts_swap_cost: true });
  assert.ok(r.unchecked.some((u) => u.id === 'unhedged-direction'));
});

test('a claim at or below 0 has no flip', () => {
  const r = run({ ...orca, gross_fees_usd: 100, liquidity_source: 'hourly_snapshot' });
  assert.equal(r.claimed_net_usd, -70);
  assert.equal(r.sign_flips.length, 0);
});

test('bad input is refused with a reason', () => {
  assert.equal(stressTestInput.safeParse({ ...orca, costs_usd: -5 }).success, false);
  assert.equal(stressTestInput.safeParse({ ...orca, capital_usd: 0 }).success, false);
  assert.equal(stressTestInput.safeParse({ ...orca, typo_field: 1 }).success, false);
  assert.throws(() => run({ ...orca, costs_usd: -5 }));
});

test('every number has kind, source, date and scope, and the text is short and gives no advice', () => {
  const cases = [
    { ...orca, liquidity_source: 'hourly_snapshot', median_hold_minutes: 30, counts_swap_cost: false, recentres: 20, token_transfer_fee_bps: 100, fixed_monthly_usd: 70, hedge_mark: 'pool', asset_class: 'tokenized_stock' },
    { ...orca }, { ...orca, venue: 'aero' }, { ...orca, venue: 'meteora', style: 'perp_hedged' },
    { ...orca, style: 'cross_venue_arb', fill_fraction: 1 },
  ];
  for (const c of cases) {
    const r = run(c);
    for (const x of [...r.lines, ...r.scenarios]) {
      assert.match(x.source, /^mcp\/EVIDENCE\.md#[a-z0-9.-]+$/);
      assert.match(x.as_of, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(x.scope.length > 10);
      assert.ok(x.effect_usd.low <= x.effect_usd.high);
    }
    const t = stressTestText(r);
    assert.ok(wordCount(t) < 350, `${wordCount(t)} words`);
    assert.doesNotMatch(t, /\b(buy|deposit|safe)\b/i);
  }
});

test('the text of a measured line keeps its limit: ZEC-USDC did not need the haircut', () => {
  const r = run({ ...orca, liquidity_source: 'hourly_snapshot', median_hold_minutes: 30, counts_swap_cost: true });
  assert.match(stressTestText(r), /ZEC-USDC, with steady liquidity, gave 0\.978/);
});

test('the persistence of liquidity pools is not quoted for an arbitrage', () => {
  const r = run({ ...orca, style: 'cross_venue_arb', fill_fraction: 0.5 });
  assert.equal(r.unchecked.some((u) => u.id === 'short-window'), false);
});
