// Takes the result that a backtest claims and applies the gaps that were MEASURED for that kind of test.
// Each line acts on another part of the result (fees, hedge, swaps, token fee, fixed cost). Lines add, they never multiply.
import { z } from 'zod';
import { loadGaps, venueKey } from './data.ts';
import { fit, round2, span, usd } from './text.ts';
import type { EffectLine, Gap, Range, ScenarioLine, SignFlip, StressTestResult, Unchecked } from './types.ts';

const num = z.number().finite();
export const stressTestInput = z.strictObject({
  venue: z.string().min(1).max(120).describe('Name of the venue, for example "Orca", "Raydium CLMM", "Meteora DLMM", "Uniswap v3 on Base"'),
  style: z.enum(['static_range', 'recentering', 'perp_hedged', 'cross_venue_arb']).describe('perp_hedged = a range that does not move, with a hedge. A range that moves is recentering, hedged or not'),
  capital_usd: num.positive().describe('Money in the position. Not the hedge margin'),
  period_days: num.positive().max(3_650),
  gross_fees_usd: num.min(0).describe('Fee income that the test claims for the period. For cross_venue_arb: the gross profit of the price gaps'),
  price_and_range_pnl_usd: num.describe('Everything from price: range loss, direction, hedge result. Usually negative'),
  costs_usd: num.min(0).describe('All costs already in the test, as a positive number. Without fixed_monthly_usd'),
  liquidity_source: z.enum(['every_swap', 'hourly_snapshot', 'daily_or_tvl']).optional().describe('Where the test reads the liquidity of other people'),
  hedge_mark: z.enum(['perp', 'pool']).optional().describe('Price that values the hedge in the test: the perp price or the pool price'),
  asset_class: z.enum(['tokenized_stock', 'crypto', 'stable']).optional().describe('The volatile token of the pool. The hedge gap was measured on tokenized stocks only'),
  token_transfer_fee_bps: num.min(0).max(10_000).optional().describe('Token-2022 transfer fee of the token, if any'),
  recentres: num.min(0).optional().describe('Number of times that the range moved in the period'),
  swap_cost_bps: num.min(0).max(10_000).optional().describe('One-way cost of the swap at a re-centre, on the swapped amount'),
  counts_swap_cost: z.boolean().optional().describe('true if costs_usd already holds the swap at each re-centre'),
  fill_fraction: num.min(0).max(1).optional().describe('cross_venue_arb: 0 = filled at the shown price, 1 = filled at the worst price that the venue guarantees'),
  fixed_monthly_usd: num.min(0).optional().describe('Server and data cost a month, if it is NOT in costs_usd'),
  median_hold_minutes: num.positive().optional().describe('Median life of one position or one range'),
});
export type StressTestInput = z.input<typeof stressTestInput>;

const OWN = {
  source: 'mcp/EVIDENCE.md#your-own-numbers', as_of: '2026-12-24',
  scope: 'arithmetic on the numbers of the caller, valid for any venue',
};
const SWAP_SHARE = 0.5; // a balanced range that price has left holds one token: half of it is swapped
const DAYS_A_MONTH = 365.25 / 12;
const scaled = (by: number, a: number, b: number): Range => ({ low: Math.min(by * a, by * b), high: Math.max(by * a, by * b) });
const shift = (x: number, r: Range): Range => ({ low: round2(x + r.low), high: round2(x + r.high) });
const rounded = (r: Range): Range => ({ low: round2(r.low), high: round2(r.high) });

export function stressTest(raw: StressTestInput, gaps: Gap[] = loadGaps()): StressTestResult {
  const i = stressTestInput.parse(raw);
  const row = (id: string): Gap => {
    const g = gaps.find((x) => x.id === id);
    if (!g) throw new Error(`gaps.json has no row "${id}"`);
    return g;
  };
  const rangeOf = (g: Gap): [number, number] => {
    if (!g.range) throw new Error(`gaps.json row "${g.id}" has no range`);
    return g.range;
  };

  const arb = i.style === 'cross_venue_arb';
  const venue = venueKey(i.venue);
  const family = arb ? 'cross_venue' as const : venue === 'dlmm' ? 'solana_dlmm' as const : venue ? 'solana_clmm' as const : 'out_of_scope' as const;
  const solana = family === 'solana_clmm' || family === 'solana_dlmm';
  const claimed = i.gross_fees_usd + i.price_and_range_pnl_usd - i.costs_usd;
  const moves = i.style === 'recentering' || (i.recentres ?? 0) > 0;
  const weeks = i.period_days / 7;

  const lines: EffectLine[] = [], scenarios: ScenarioLine[] = [], unchecked: Unchecked[] = [], checks: string[] = [];
  const addLine = (g: Gap, what: string, effect: Range, id = g.id) => {
    lines.push({ id, what, effect_usd: rounded(effect), kind: g.kind === 'measured' ? 'measured' : 'estimate', source: g.source, as_of: g.as_of, scope: g.scope, caveat: g.caveat });
    checks.push(g.check);
  };
  const addOwn = (id: string, what: string, effect: number) =>
    lines.push({ id, what, effect_usd: rounded({ low: effect, high: effect }), kind: 'estimate', ...OWN, caveat: 'The answer is as good as the number that you gave.' });
  const addScenario = (g: Gap, condition: string, effect: Range, id = g.id) =>
    scenarios.push({ id, condition, effect_usd: rounded(effect), net_usd: shift(claimed, effect), kind: 'scenario', source: g.source, as_of: g.as_of, scope: g.scope });
  const flag = (id: string, text: string, source: string, check?: string) => {
    unchecked.push({ id, text, source });
    if (check) checks.push(check);
  };
  const flagGap = (id: string) => { const g = row(id); flag(id, `${g.finding} ${g.caveat}`, g.source, g.check); };

  // 1. Fees: where the liquidity of other people comes from.
  if (!arb) {
    const hold = i.median_hold_minutes;
    const g = row(hold !== undefined && hold < 60 ? 'hourly-liquidity-under-1h' : hold !== undefined && hold >= 480 ? 'hourly-liquidity-8h-or-more' : 'hourly-liquidity-any-hold');
    const [lo, hi] = rangeOf(g);
    const effect = scaled(i.gross_fees_usd, lo - 1, hi - 1);
    if (family === 'solana_clmm') {
      const sizeMeasured = i.capital_usd >= 500 && i.capital_usd <= 5_000;
      if (i.liquidity_source === 'hourly_snapshot' && sizeMeasured) addLine(g, `Hourly liquidity snapshot: real fees were ${lo} to ${hi} times the model fees.`, effect);
      else if (i.liquidity_source === 'hourly_snapshot') addScenario(g, `If the hourly-snapshot gap is the same at your size. It was measured on positions of 500 to 5,000 USD: real fees were ${lo} to ${hi} times the model fees.`, effect);
      else if (i.liquidity_source === undefined) addScenario(g, 'If your liquidity comes from an hourly snapshot.', effect);
      else if (i.liquidity_source === 'daily_or_tvl') flag('coarse-liquidity', 'Daily liquidity or TVL: its error was not measured. An hourly snapshot already over-paid in 3 of 4 pools. TVL also counts money outside the active range.', g.source, g.check);
      else flagGap('per-swap-liquidity');
    } else if (family === 'solana_dlmm') {
      flagGap('dlmm-one-bin-fill');
      if (i.liquidity_source !== 'every_swap') flag('coarse-liquidity', 'The hourly-snapshot error was measured on Orca and Raydium, not on Meteora bins.', g.source, g.check);
    } else if (i.liquidity_source !== 'every_swap') {
      flag('coarse-liquidity', 'The error of a liquidity snapshot was measured on Solana CLMM pools only. Its size on this venue is not known.', g.source, g.check);
    }
  }

  // 2. Hedge: the price that values it.
  if (!arb && (i.style === 'perp_hedged' || i.hedge_mark !== undefined)) {
    // Under one re-centre a week the range behaves like a fixed one.
    const movesWeekly = moves && (i.recentres === undefined || i.recentres >= weeks);
    const g = row(movesWeekly ? 'hedge-pool-mark-recentring' : 'hedge-pool-mark-static');
    const [lo, hi] = rangeOf(g);
    const effect = scaled(i.capital_usd * weeks, lo, hi);
    const inScope = family === 'solana_clmm' && (i.asset_class === 'tokenized_stock' || i.asset_class === undefined);
    if (i.hedge_mark !== 'perp') {
      const when = [i.hedge_mark === undefined ? 'the hedge is valued at the pool price' : '', i.asset_class === undefined ? 'the token is a tokenized stock' : ''].filter(Boolean).join(' and ');
      if (inScope && when === '' && i.period_days <= 28) addLine(g, 'Hedge valued at the pool price, not at the perp price.', effect);
      else if (inScope && when === '') addScenario(g, `If each of your ${Math.round(weeks)} weeks costs the same as the one week that we measured.`, effect);
      else if (inScope) addScenario(g, `If ${when}.`, effect);
      else flag('hedge-pool-mark', 'A hedge valued at the pool price hides the lag between pool and perp. The size was measured on tokenized-stock pools of Orca and Raydium only. Here it is not known.', g.source, g.check);
    }
    flagGap('hedge-liquidation');
  }

  // 3. The swap at each re-centre.
  if (!arb && moves && i.counts_swap_cost !== true) {
    const g = row('recentre-swap-cost');
    const [lo, hi] = rangeOf(g);
    const per = SWAP_SHARE * i.capital_usd / 10_000; // USD for each bps of cost
    const own = i.swap_cost_bps;
    if (i.recentres === undefined) {
      const bps = own ?? (solana ? g.value : null);
      const left = bps && claimed > 0 ? ` At ${bps} bps one way the claimed net is gone after ${Math.ceil(claimed / (per * bps))} re-centres.` : '';
      flag('missing-swap-cost', `Each re-centre swaps about half of the position. Give recentres to price it.${left}`, g.source, g.check);
    } else if (i.recentres > 0) {
      const swapped = `${i.recentres} re-centres, each swaps about half of the position`;
      if (own !== undefined) {
        const cost = -i.recentres * per * own;
        if (i.counts_swap_cost === false) addOwn('missing-swap-cost', `${swapped}, at your ${own} bps.`, cost);
        else addScenario({ ...g, ...OWN }, 'If costs_usd does not hold the swap at each re-centre.', { low: cost, high: cost }, 'missing-swap-cost');
      } else if (solana) {
        const effect = scaled(-i.recentres * per, lo, hi);
        if (i.counts_swap_cost === false) addLine(g, `${swapped}, at ${lo} to ${hi} bps one way.`, effect, 'missing-swap-cost');
        else addScenario(g, 'If costs_usd does not hold the swap at each re-centre.', effect, 'missing-swap-cost');
      } else flag('missing-swap-cost', 'Each re-centre swaps about half of the position. No swap cost was measured for this venue. Give swap_cost_bps.', g.source, g.check);
    }
  }

  // 4. A token that takes a fee on each transfer.
  if (!arb && (i.token_transfer_fee_bps ?? 0) > 0) {
    const g = row('token-transfer-fee');
    const [lo, hi] = rangeOf(g);
    const cycles = 1 + (i.recentres ?? 0);
    const fee = i.capital_usd * i.token_transfer_fee_bps! / 10_000;
    const what = `Transfer fee of the token at each open and close (${cycles} cycle${cycles === 1 ? '' : 's'}).`;
    addLine(solana ? g : { ...g, ...OWN, kind: 'estimate' }, what, scaled(-cycles * fee, lo, hi));
  }

  // 5. Fixed cost, for the days of the test.
  if ((i.fixed_monthly_usd ?? 0) > 0) {
    addOwn('fixed-monthly-cost', `Fixed cost for ${i.period_days} days.`, -i.fixed_monthly_usd! * i.period_days / DAYS_A_MONTH);
  }

  // 6. Arbitrage between venues: nobody observed a real fill, so nothing here enters the net.
  if (arb) {
    const g = row('arb-guaranteed-price');
    const [lo, hi] = rangeOf(g);
    if (i.fill_fraction === undefined) flag('fill-fraction', g.finding, g.source, g.check);
    else if (i.fill_fraction > 0) addScenario(g, `If fills land ${i.fill_fraction} of the way from the shown price to the guaranteed price.`, scaled(i.gross_fees_usd * i.fill_fraction, lo - 1, hi - 1));
    flagGap('arb-delay');
    flagGap('arb-capital');
  } else {
    for (const id of ['crowd-liquidity-x1.25', 'crowd-liquidity-x2']) {
      const g = row(id);
      addScenario(g, g.finding, { low: i.gross_fees_usd * (g.value! - 1), high: i.gross_fees_usd * (g.value! - 1) });
    }
    if (i.price_and_range_pnl_usd > 0) flagGap('unhedged-direction');
  }
  if (!arb && i.period_days < 28) {
    const g = row('short-window');
    if (family === 'solana_dlmm') flag(g.id, `${g.finding} Simulated weeks on Meteora DLMM. ${g.caveat}`, g.source, g.check);
    else flag(g.id, 'The test is shorter than four weeks. Too short to show that the result lasts. We measured that on Meteora DLMM only.', g.source, g.check);
  }

  const fromData = lines.filter((l) => l.source !== OWN.source);
  const status = fromData.some((l) => l.kind === 'measured') ? 'measured' as const : fromData.length > 0 ? 'estimated' as const : lines.length > 0 ? 'arithmetic_only' as const : 'no_evidence' as const;
  const sum = lines.reduce((s, l) => ({ low: s.low + l.effect_usd.low, high: s.high + l.effect_usd.high }), { low: 0, high: 0 });
  const net = lines.length > 0 ? shift(claimed, sum) : null;

  const flips: SignFlip[] = [];
  const flip = (line_id: string, to: Range) => {
    if (claimed > 0 && to.low < 0) flips.push({ line_id, from_usd: round2(claimed), to_usd: to, reach: to.high < 0 ? 'whole_range' : 'part_of_range' });
  };
  for (const l of lines) flip(l.id, shift(claimed, l.effect_usd));
  if (lines.length > 1) flip('all_lines', net!);

  const summary = {
    measured: 'Gaps that were measured on tests of this kind apply to your result.',
    estimated: 'Gaps that we estimated on tests of this kind apply to your result. They come from simulated positions on real prices, not from real fills.',
    arithmetic_only: family === 'out_of_scope' ? 'No measured gap covers this venue. The lines are arithmetic on your own numbers.' : 'No measured gap applies to these inputs. The lines are arithmetic on your own numbers.',
    no_evidence: family === 'out_of_scope' ? 'No evidence: no measured gap covers this venue.' : family === 'cross_venue' ? 'No evidence: no real fill was observed, so there are only scenarios.' : 'No evidence: no measured gap applies to these inputs. That does not confirm the result.',
  }[status];

  return {
    status, venue_family: family, summary, claimed_net_usd: round2(claimed), net_after_lines_usd: net, lines, sign_flips: flips,
    scenarios, unchecked, next_checks: [...new Set(checks)],
  };
}

export function stressTestText(r: StressTestResult): string {
  const flips = r.sign_flips.map((f) => `${f.line_id} (${f.reach === 'whole_range' ? 'in the whole range' : 'in part of the range'})`);
  return fit([
    r.summary,
    `Claimed net: ${usd(r.claimed_net_usd)}.` + (r.net_after_lines_usd ? ` After the lines below: ${span(r.net_after_lines_usd)}.` : ''),
    r.claimed_net_usd <= 0 ? 'The claim is not above 0 before any gap.' : flips.length > 0 ? `The sign can change with: ${flips.join(', ')}.` : '',
    ...r.lines.map((l) => `- ${l.what} ${span(l.effect_usd)} [${l.kind}, ${l.as_of}, ${l.source}] Measured on: ${l.scope}. Limit: ${l.caveat}`),
    r.scenarios.length > 0 ? 'What-if values, not in the net, each one alone:' : '',
    ...r.scenarios.map((s) => `- ${s.condition} Net ${span(s.net_usd)}.`),
    r.next_checks.length > 0 ? 'Check next:' : '',
    ...r.next_checks.slice(0, 4).map((c) => `- ${c}`),
    r.unchecked.length > 0 ? 'Not checked here:' : '',
    ...r.unchecked.map((u) => `- ${u.text}`),
  ].filter(Boolean));
}
