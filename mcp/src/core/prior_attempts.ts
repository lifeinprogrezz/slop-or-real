import { z } from 'zod';
import { loadAttempts, venueKey } from './data.ts';
import { actionInput, factLines, factsFor, platformInput } from './facts.ts';
import { fit } from './text.ts';
import type { Attempt } from './types.ts';

export const priorAttemptsInput = z.strictObject({
  idea: z.string().min(3).max(2_000).describe('The idea in plain words, in English'),
  platform: platformInput,
  action: actionInput,
  venue: z.string().max(80).optional().describe('Changes the order only'),
  style: z.string().max(80).optional().describe('Changes the order only, for example static_range, recentering, perp_hedged, copy, yield'),
});
export type PriorAttemptsInput = z.input<typeof priorAttemptsInput>;

const STOP = new Set(('a an and are as at be but by can do for from get have how i if in into is it its make me my no not of on or our so than that the their ' +
  'them then they this to up use want we what when which who will with would you your else something entirely idea strategy trade trading test pool pools ' +
  'token tokens usd money profit provide run keep small new good high low').split(' '));
/** Crude stem: enough to join wallet and wallets, loop and looping, hedged and hedge. */
const stem = (w: string): string => {
  const s = w.replace(/ies$/, 'y').replace(/(?<=[a-z]{3})(?:ing|ed|ers|er|es|s)$/, '').replace(/e$/, '');
  return s.replace(/([b-df-hj-np-tv-z])\1$/, '$1');
};
const words = (s: string): string[] =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w.length > 1 && !STOP.has(w)).map(stem);

const CAVEAT = 'A failed test shows what happened in that sample. It does not prove that the idea never works.';
const FOR_THE_AGENT = 'Answer in the language of the user, in plain words. 1. Answer first what the person asked, with a clear opinion. 2. Then say what happened when somebody really tried this: the one or two results closest to the idea, each with its number, its size and its limit. ' +
  'Say if it was real money, paper, a simulation or a study, and name the source. Leave out each result on another market or another kind of trade, also if it is in this answer. 3. Work with the numbers of the person: what has to be true to break even after costs. If a number is missing, name the one that decides. ' +
  'Do each sum twice. Cost of a month = round trips in the month x cost of one round trip, as a share of the money in each trade: 300 round trips at 0.09 % cost 27 %, and leverage multiplies that share. ' +
  '4. End with the cheapest next test: what to record, how many trades or days, and the loss at which to stop. Do not send the person to a tool and do not name a field';
const NEXT = 'If the user has a target return, a capital or a fixed monthly cost, call capital_check with their own rates. If they have a test result, call audit_test or stress_test.';

/** The kinds of trade that each style of attempt can speak about. */
const TRADES: Record<string, readonly string[]> = {
  copy: ['copy_trader'], cross_venue_arb: ['price_gap'], market_making: ['quote_both_sides', 'earn_rebates'], event: ['price_gap', 'buy_and_hold'],
  yield: ['deposit_for_yield', 'collect_funding', 'sell_options', 'provide_liquidity'], signal: ['provide_liquidity'],
  static_range: ['provide_liquidity'], recentering: ['provide_liquidity'], perp_hedged: ['provide_liquidity'], full_range: ['provide_liquidity'],
};
/** Attempts whose trade or market is not the usual one of their style. */
const TRADE_OF: Record<string, readonly string[]> = {
  'funding-basis': ['collect_funding'], 'option-selling': ['sell_options'], 'lending-rotation': ['deposit_for_yield'], 'leveraged-stable-loops': ['deposit_for_yield'],
  'compute-price-prediction-market': ['bet_on_outcome', 'run_fixed_rule', 'price_gap'],
};
const MARKETS_OF: Record<string, readonly string[]> = {
  'broker-chain-stock-gap': ['stocks_options'], 'chain-perp-stock-gap': ['stocks_options'], 'pool-against-perp-arbitrage': ['crypto_other', 'liquidity_pool'],
  'copy-smart-token-wallets': ['new_tokens', 'crypto_other'], 'copy-lp-wallets-with-delay': ['liquidity_pool'], 'follow-persistent-lp-winners': ['liquidity_pool'],
  'prediction-market-rewards': ['prediction_market'], 'compute-price-prediction-market': ['prediction_market'], 'order-book-market-making': ['crypto_other'],
};
/** False only when the person named a trade or a market and the attempt is about another one. */
const near = (a: Attempt, platform: string, action: string) =>
  (action === 'unclear' || (TRADE_OF[a.id] ?? TRADES[a.style] ?? [action]).includes(action)) &&
  (platform === 'not_named' || (MARKETS_OF[a.id] ?? [platform]).includes(platform));

/** The attempts that share the idea, best first, with their keywords. */
export function matchAttempts(i: { idea: string; venue?: string | undefined; style?: string | undefined }, data: Attempt[] = loadAttempts()): Attempt[] {
  const asked = new Set(words(i.idea));
  const docs = data.map((a) => ({ a, key: new Set(words(a.keywords.join(' '))), idea: new Set(words(a.idea)) }));
  // A word that many attempts share says little.
  const weight = (w: string) => Math.log(1 + docs.length / (1 + docs.filter((d) => d.key.has(w) || d.idea.has(w)).length));

  const scored = docs.map(({ a, key, idea }) => {
    let score = 0, hits = 0;
    for (const w of asked) {
      if (key.has(w)) { score += 2 * weight(w); hits += 1; }
      else if (idea.has(w)) { score += weight(w); hits += 1; }
    }
    // A full keyword phrase is stronger than loose words.
    const phrases = a.keywords.filter((k) => { const p = words(k); return p.length > 0 && p.every((w) => asked.has(w)); }).length;
    score += 1.5 * phrases;
    const venue = i.venue === undefined ? null : venueKey(i.venue) ?? i.venue.toLowerCase();
    if (score > 0 && venue && a.venue.includes(venue)) score += 0.5;
    if (score > 0 && i.style?.toLowerCase() === a.style) score += 0.5;
    return { a, score, relevant: phrases > 0 || hits >= 2 };
  }).filter((x) => x.relevant).sort((x, y) => y.score - x.score || x.a.id.localeCompare(y.a.id));

  const top = scored[0]?.score ?? 0;
  return scored.filter((x) => x.score >= 0.55 * top).slice(0, 3).map((x) => x.a);
}

export function priorAttempts(raw: PriorAttemptsInput, data: Attempt[] = loadAttempts()) {
  const i = priorAttemptsInput.parse(raw);
  const attempts = matchAttempts(i, data.filter((a) => near(a, i.platform, i.action)))
    .map(({ id, idea, rule_date, verdict, killed_by, numbers, trials, caveat, source }) => ({ id, idea, rule_date, verdict, killed_by, numbers, trials, caveat, source }));
  const what_happened = factsFor(i.platform, i.action, i.idea);
  return {
    status: attempts.length + what_happened.length > 0 ? 'found' as const : 'no_evidence' as const,
    kind: 'estimate' as const,
    for_the_agent: FOR_THE_AGENT,
    attempts,
    what_happened,
    note: attempts.length + what_happened.length > 0 ? CAVEAT :
      'We tested nothing near this idea. That says nothing about the idea. Answer from your own knowledge and do not mention this search or tests of other markets.',
    next: NEXT,
  };
}

export function priorAttemptsText(r: ReturnType<typeof priorAttempts>): string {
  return fit([
    `For the agent: ${r.for_the_agent}.`,
    r.note,
    ...r.attempts.map((a) =>
      `- ${a.idea} (${a.rule_date}). Verdict: ${a.verdict}. Why: ${a.killed_by}` +
      `${a.numbers.length > 0 ? ` Numbers: ${a.numbers.slice(0, 3).join('; ')}.` : ''}` +
      ` Variants tried: ${a.trials ?? 'not known'}. Limit: ${a.caveat} Source: ${a.source}.`),
    ...factLines(r.what_happened),
    `Next: ${r.next}`,
  ], 600);
}
