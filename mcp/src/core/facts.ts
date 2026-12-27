// What happened when somebody really tried it: short findings from five weeks of tests and the studies that we read.
import { z } from 'zod';
import { loadFacts } from './data.ts';
import type { Fact } from './types.ts';

export const PLATFORMS = ['new_tokens', 'prediction_market', 'perps', 'forex_cfd', 'stocks_options', 'crypto_exchange', 'crypto_other', 'liquidity_pool', 'dollar_yield', 'not_named', 'none'] as const;
export const ACTIONS = ['ai_picks_trades', 'copy_trader', 'signal_group', 'quote_both_sides', 'earn_rebates', 'price_gap', 'collect_funding', 'grid_bot', 'run_fixed_rule', 'test_rule', 'paper_vs_real', 'ai_research',
  'provide_liquidity', 'deposit_for_yield', 'sell_options', 'bet_on_outcome', 'buy_and_hold', 'sell_or_teach', 'explainer', 'other_income', 'unclear'] as const;
export const platformInput = z.enum(PLATFORMS).default('not_named').describe('Where the money is traded. new_tokens: memecoins and pump.fun. perps: crypto futures, also Hyperliquid. crypto_exchange: spot. crypto_other: DEX or on-chain. dollar_yield: vaults, lending, stablecoins. none: no market');
export const actionInput = z.enum(ACTIONS).default('unclear').describe('What makes the money, the main thing only. ai_picks_trades: a model or agent decides. run_fixed_rule: a bot with set rules. test_rule: a backtest. paper_vs_real: compares both. ai_research: AI looks for strategies. deposit_for_yield: vault, lending or staking');

/** The one finding for this market and this kind of trade, or none. A near match is no match: a loose comparison makes an answer worse. */
export function factFor(platform: string, action: string, data: Fact[] = loadFacts()) {
  return data.filter((f) => f.pairs.includes(`${platform}/${action}`)).slice(0, 1).map(view);
}

const plain = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/(?<=[a-z]{3})s\b/g, '').trim()} `;
/** At most `limit` findings for a person who asks about an idea: the exact pair first, then the same market and trade by words in common and strength. */
export function factsFor(platform: string, action: string, idea: string, limit = 3, data: Fact[] = loadFacts()) {
  const body = plain(idea), first = `${platform}/${action}`;
  return data.filter((f) => f.scope.platforms.includes(platform) && f.scope.actions.includes(action))
    .map((f) => ({ f, score: (f.pairs.includes(first) ? 3 : 0) + Math.min(3, 1.5 * f.keywords.filter((k) => body.includes(plain(k))).length) + (2 - f.rank) }))
    .sort((a, b) => b.score - a.score || a.f.id.localeCompare(b.f.id)).slice(0, limit).map(({ f }) => view(f));
}
const view = (f: Fact) => ({ id: f.id, fits_posts_about: f.fits, fact: f.fact, means: f.means, n: f.n, kind: f.kind, caveat: f.caveat, source: f.source });

const HOW = { measured: 'Measured by the Slop or real project', sourced: 'From a source that we read', model: 'Simulated or computed by the Slop or real project, no real money' };
export const factLines = (facts: ReturnType<typeof factsFor>): string[] =>
  facts.map((f) => `- What happened (for posts about ${f.fits_posts_about}): ${f.fact} So: ${f.means} (${HOW[f.kind]}. ${f.source.startsWith('http') ? `${f.source} ` : ''}Limit: ${f.caveat})`);
