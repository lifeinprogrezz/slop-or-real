import assert from 'node:assert/strict';
import { test } from 'node:test';
import { priorAttempts, priorAttemptsText } from '../src/core/prior_attempts.ts';
import { wordCount } from '../src/core/text.ts';
import type { Attempt } from '../src/core/types.ts';

const mk = (id: string, idea: string, keywords: string[], venue: string[], style: string): Attempt => ({
  id, idea, keywords, venue, style, rule_date: '2026-11-24', verdict: 'fail', killed_by: 'costs', trials: 3,
  numbers: [], source: `mcp/EVIDENCE.md#${id}`, caveat: 'one week',
});
const set = [
  mk('copy', 'Copy the winners', ['copy wallet', 'follow winners', 'smart money'], ['orca'], 'copy'),
  mk('loop', 'Loop a stable asset', ['leverage loop', 'lending'], ['morpho'], 'yield'),
  mk('hedge', 'Hedged range on stocks', ['perp hedge', 'tokenized stock'], ['raydium'], 'perp_hedged'),
];

test('finds the matching attempt first and leaves the others out', () => {
  const r = priorAttempts({ idea: 'I want to copy the wallets of smart money LPs' }, set);
  assert.equal(r.status, 'found');
  assert.deepEqual(r.attempts.map((a) => a.id), ['copy']);
});
test('no shared idea gives no_evidence', () => {
  const r = priorAttempts({ idea: 'sports betting on football' }, set);
  assert.equal(r.status, 'no_evidence');
  assert.equal(r.attempts.length, 0);
});
test('venue and style alone never create a match', () => {
  assert.equal(priorAttempts({ idea: 'something else entirely', venue: 'orca', style: 'copy' }, set).attempts.length, 0);
});
test('real data: DOGE-SOL is told in full', () => {
  const r = priorAttempts({ idea: 'hedged static range on DOGE-SOL', venue: 'meteora' });
  const d = r.attempts[0];
  assert.equal(d?.id, 'doge-sol-hedged-range');
  const all = JSON.stringify(d);
  assert.match(all, /4 of 4/);
  assert.match(all, /2 of 6/);
  assert.match(all, /owner/i);
});
test('real data: common ideas find their attempt', () => {
  const want: [string, string][] = [
    ['follow the LP wallets that keep winning', 'follow-persistent-lp-winners'],
    ['funding rate basis trade on BTC and ETH', 'funding-basis'],
    ['market making on a Solana order book', 'order-book-market-making'],
    ['provide liquidity to new launch pools', 'launch-pool-lp'],
    ['buy stablecoins when they depeg', 'depeg-discounts'],
    ['copy trading smart wallets', 'copy-smart-token-wallets'],
  ];
  for (const [idea, id] of want) {
    const ids = priorAttempts({ idea }).attempts.map((a) => a.id);
    assert.ok(ids.includes(id), `${idea}: ${ids.join(', ')}`);
    assert.ok(ids.length <= 5);
  }
});
test('text is short and keeps the caveat', () => {
  const r = priorAttempts({ idea: 'hedged liquidity range pool swap fees LP rule copy burst' });
  const t = priorAttemptsText(r);
  assert.ok(wordCount(t) < 350, `${wordCount(t)}`);
  assert.match(t, /does not prove that the idea never works/);
});
test('a match names the next tool for a target or a fixed cost', () => {
  const r = priorAttempts({ idea: 'copy the wallets of smart money' }, set);
  assert.match(r.next, /capital_check/);
  assert.match(priorAttemptsText(r), /capital_check/);
});
