import { z } from 'zod';
import { loadAttempts, venueKey } from './data.ts';
import { fit } from './text.ts';
import type { Attempt } from './types.ts';

export const priorAttemptsInput = z.strictObject({
  idea: z.string().min(3).max(2_000).describe('The idea in plain words, in English'),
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
const NEXT = 'If the user has a target return, a capital or a fixed monthly cost, call capital_check with their own rates. If they have a test result, call audit_test or stress_test.';

export function priorAttempts(raw: PriorAttemptsInput, data: Attempt[] = loadAttempts()) {
  const i = priorAttemptsInput.parse(raw);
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
  const attempts = scored.filter((x) => x.score >= 0.35 * top).slice(0, 5).map((x) => x.a);
  return {
    status: attempts.length > 0 ? 'found' as const : 'no_evidence' as const,
    kind: 'estimate' as const,
    attempts,
    register_size: data.length,
    note: attempts.length > 0 ? CAVEAT :
      'No attempt in this register matches. That says nothing about the idea. Try other words for the mechanism.',
    next: NEXT,
  };
}

export function priorAttemptsText(r: ReturnType<typeof priorAttempts>): string {
  return fit([
    r.note,
    ...r.attempts.map((a) =>
      `- ${a.idea} (${a.rule_date}). Verdict: ${a.verdict}. Why: ${a.killed_by}` +
      `${a.numbers.length > 0 ? ` Numbers: ${a.numbers.slice(0, 3).join('; ')}.` : ''}` +
      ` Variants tried: ${a.trials ?? 'not known'}. Limit: ${a.caveat} Source: ${a.source}.`),
    `Next: ${r.next}`,
  ]);
}
