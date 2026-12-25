import { z } from 'zod';
import { loadBaseRates, venueKey } from './data.ts';
import { fit } from './text.ts';
import type { BaseRateCell, BaseRates } from './types.ts';

export const lpBaseRatesInput = z.strictObject({
  venue: z.string().min(1).max(80).describe('Meteora DLMM, Orca or Raydium CLMM, or "all" for the three together'),
  month: z.enum(['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']).optional().describe('Month of the open, 2026-06 to 2026-12'),
  life: z.enum(['under_1h', '1h_to_1d', '1d_to_7d', 'over_7d']).optional().describe('Time between open and close'),
  deposit_bucket: z.enum(['under_10', '10_to_100', '100_to_1k', '1k_to_10k', 'over_10k']).optional().describe('Largest single deposit, USD'),
});
export type LpBaseRatesInput = z.input<typeof lpBaseRatesInput>;

// Kept first when a parent is searched: life, then month, then size.
const DIMS = ['life', 'month', 'deposit_bucket'] as const;
type Dim = (typeof DIMS)[number];

export function lpBaseRates(raw: LpBaseRatesInput, data: BaseRates = loadBaseRates()) {
  const i = lpBaseRatesInput.parse(raw);
  const all = /^all$/i.test(i.venue.trim());
  const venue = all ? undefined : venueKey(i.venue);
  const asked = DIMS.filter((d) => i[d] !== undefined);
  const base = { kind: data.kind, source: data.source, as_of: data.as_of, scope: data.scope, period: data.period, caveats: data.caveats };
  const none = (why: string) =>
    ({ status: 'no_evidence' as const, why, cell: null, fallback: false, nearest_parent: null as BaseRateCell | null, dropped: [] as Dim[], ...base });

  if (venue === null || venue === 'solana_clmm') {
    return none('The census covers Meteora DLMM, Orca Whirlpool and Raydium CLMM only. Pass one of them, or "all".');
  }
  const cells = Object.values(data.tables).flat()
    .filter((c) => c.n_positions >= data.floor.positions && c.n_wallets >= data.floor.wallets);
  const find = (keep: readonly Dim[]) =>
    cells.find((c) => c.venue === venue && DIMS.every((d) => c[d] === (keep.includes(d) ? i[d] : undefined)));

  const exact = find(asked);
  if (exact) return { status: 'found' as const, why: '', cell: exact, fallback: false, nearest_parent: null as BaseRateCell | null, dropped: [] as Dim[], ...base };

  // Most dimensions kept first. DIMS order breaks a tie.
  const subsets: Dim[][] = [];
  for (let m = (1 << asked.length) - 2; m >= 0; m--) subsets.push(asked.filter((_, k) => m & (1 << (asked.length - 1 - k))));
  subsets.sort((a, b) => b.length - a.length);
  for (const keep of subsets) {
    const parent = find(keep);
    if (parent) {
      return {
        ...none('This cell is not published: it was not computed, or it is under the privacy floor. The nearest published parent is a wider group.'),
        fallback: true, nearest_parent: parent, dropped: asked.filter((d) => !keep.includes(d)),
      };
    }
  }
  return none('No published cell matches.');
}

const cellText = (c: BaseRateCell): string => {
  const q = c.net_pct_of_deposit;
  return [
    `Group: ${[c.venue ?? 'all venues', c.life, c.month, c.deposit_bucket].filter(Boolean).join(', ')}. ${c.n_positions} closed positions, ${c.n_wallets} wallets.`,
    `Below holding: ${c.share_below_holding_pct} % of positions` +
      (c.wallets_net_below_pct === undefined ? '.' : `, ${c.wallets_net_below_pct} % of wallets on their sum.`),
    c.share_below_after_10_cents_pct === undefined ? '' : `With 10 cents of network cost for each position: ${c.share_below_after_10_cents_pct} % (scenario).`,
    q ? `Net against holding, % of the money put in: p5 ${q.p5}, p25 ${q.p25}, median ${q.p50}, p75 ${q.p75}, p95 ${q.p95}.` : '',
    c.fees_over_loss == null ? '' : `Fees divided by loss, in the positions that lost before fees: ${c.fees_over_loss}.`,
  ].filter(Boolean).join('\n');
};

export function lpBaseRatesText(r: ReturnType<typeof lpBaseRates>): string {
  const cell = r.cell ?? r.nearest_parent;
  return fit([
    r.status === 'found' ? 'Measured base rate.' : `No evidence for this cell. ${r.why}`,
    r.fallback ? `The numbers below ignore: ${r.dropped.join(', ')}.` : '',
    cell ? cellText(cell) : '',
    ...(cell ? r.caveats.map((c) => `- ${c}`) : []),
    `Opened ${r.period[0]} to ${r.period[1]}. Source: ${r.source}.`,
  ].filter(Boolean));
}
