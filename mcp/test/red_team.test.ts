// Faults that a red team found on 2026-12-24. Each test failed before the fix.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { venueKey } from '../src/core/data.ts';
import { lpBaseRates } from '../src/core/lp_base_rates.ts';
import { stressTest, stressTestText } from '../src/core/stress_test.ts';
import { capitalCheck } from '../src/core/capital_check.ts';
import { auditTest } from '../src/core/audit_test.ts';

const base = { venue: 'Orca', style: 'static_range' as const, capital_usd: 4_000, period_days: 7, gross_fees_usd: 300, price_and_range_pnl_usd: -150, costs_usd: 20, liquidity_source: 'hourly_snapshot' as const, median_hold_minutes: 30 };

test('a Raydium pool that is not a CLMM gets no CLMM number', () => {
  for (const v of ['Raydium AMM', 'raydium amm v4', 'Raydium CPMM', 'Raydium standard pool', 'Raydium LaunchLab']) {
    assert.equal(venueKey(v), null, v);
    assert.equal(lpBaseRates({ venue: v }).status, 'no_evidence', v);
    assert.equal(stressTest({ ...base, venue: v }).net_after_lines_usd, null, v);
  }
  for (const v of ['raydium', 'Raydium CLMM', 'Raydium concentrated liquidity', 'Raydium CLMM (AMM v3)']) assert.equal(venueKey(v), 'raydium', v);
});
test('the hourly gap enters the net only at the sizes that were measured', () => {
  assert.equal(stressTest(base).lines.length, 1);
  for (const capital_usd of [499, 5_001, 1_000_000]) {
    const r = stressTest({ ...base, capital_usd });
    assert.equal(r.lines.length, 0);
    assert.equal(r.net_after_lines_usd, null);
    assert.ok(r.scenarios.some((s) => /500 to 5,000 USD/.test(s.condition)));
  }
});
test('the persistence rate of Meteora is not given for another venue', () => {
  assert.doesNotMatch(stressTestText(stressTest(base)), /19\.6/);
  assert.match(stressTestText(stressTest({ ...base, venue: 'Meteora DLMM' })), /19\.6 %.*Meteora DLMM/s);
});
test('the text of a measured line names what was measured', () => assert.match(stressTestText(stressTest(base)), /Measured on: .*500 to 5,000 USD/));
test('a month outside the census is refused', () => assert.throws(() => lpBaseRates({ venue: 'orca', month: '2026-13' as never })));
test('an answer that rests on estimates only does not say measured', () => {
  const r = stressTest({ ...base, style: 'perp_hedged', asset_class: 'tokenized_stock', hedge_mark: 'pool', liquidity_source: 'every_swap' });
  assert.equal(r.status, 'estimated');
  assert.ok(r.lines.every((l) => l.kind === 'estimate'));
});
const hedged = { ...base, venue: 'Raydium CLMM', style: 'perp_hedged' as const, asset_class: 'tokenized_stock' as const, hedge_mark: 'pool' as const, liquidity_source: 'every_swap' as const, counts_swap_cost: true };
test('one re-centre in four weeks does not get the gap of a moving range', () => {
  assert.equal(stressTest({ ...hedged, period_days: 28, recentres: 1 }).lines[0]?.id, 'hedge-pool-mark-static');
  assert.equal(stressTest({ ...hedged, period_days: 28, recentres: 4 }).lines[0]?.id, 'hedge-pool-mark-recentring');
});
test('a gap measured in one week does not enter the net of a year', () => {
  const r = stressTest({ ...hedged, period_days: 365, recentres: 1 });
  assert.equal(r.net_after_lines_usd, null);
  assert.ok(r.scenarios.some((s) => /52 weeks/.test(s.condition)));
});
test('idle inventory above the risk cap leaves no corridor', () => {
  const r = capitalCheck({ fixed_monthly_usd: 0, fee_rate_month_pct: 20, other_rate_month_pct: -12, pool_active_liquidity_usd: 40_000, risk_cap_usd: 1_000, inventory_usd: 2_000 });
  assert.equal(r.corridor, null);
  assert.match(r.reason, /idle inventory/);
});
test('five results never survive 100 trials through a lucky skew', () => {
  const r = auditTest({ returns: [2, 2, 2, 2, 7], trials_direct: 100, rule_fixed_before_data: true, data_seen_before: false });
  assert.notEqual(r.verdict, 'survives_these_checks');
});
test('the verdict and the luck probability use the same hurdle', () => {
  // t = (2.5 − 2) × 4 = 2, one-sided 0.02275. Best of 100: 1 − 0.97725^100 = 0.8999.
  const r = auditTest({ mean: 2.5, sd: 1, n_periods: 16, hurdle_per_period: 2, trials_direct: 100, rule_fixed_before_data: true, data_seen_before: false });
  assert.equal(r.verdict, 'likely_luck');
  assert.ok(Math.abs(r.numbers!.best_of_all_trials_does_this_well_prob - 0.8999) < 0.001);
});
