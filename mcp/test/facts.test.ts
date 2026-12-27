import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkClaim, checkClaimText } from '../src/core/check_claim.ts';
import { loadFacts } from '../src/core/data.ts';
import { ACTIONS, factFor, factsFor, PLATFORMS } from '../src/core/facts.ts';
import { priorAttempts } from '../src/core/prior_attempts.ts';

test('each fact is short, has a sample and a limit, and names its markets', () => {
  const all = loadFacts();
  assert.equal(new Set(all.map((f) => f.id)).size, all.length);
  for (const f of all) {
    assert.ok(f.fact.split(/\s+/).length <= 48, `${f.id}: too long`);
    assert.ok(f.n.length > 5 && f.caveat.length > 10 && /\d/.test(f.fact + f.n), f.id);
    assert.ok(['measured', 'sourced', 'model'].includes(f.kind), f.id);
    assert.ok(f.scope.platforms.every((p) => (PLATFORMS as readonly string[]).includes(p)) && f.scope.actions.every((a) => (ACTIONS as readonly string[]).includes(a)), f.id);
  }
});
test('check_claim and prior_attempts put the findings in front of the sums', () => {
  const r = checkClaim({ mechanism: 'an AI agent snipes new memecoins', platform: 'new_tokens', action: 'ai_picks_trades', start_usd: 90, end_usd: 4100, n_trades: 77 });
  assert.equal(r.what_happened.length, 1);
  const text = checkClaimText(r);
  assert.ok(text.startsWith('For the agent:'), text);
  assert.ok(text.indexOf('What happened (for posts about') > 0 && text.indexOf('What happened (for posts about') < text.indexOf('Verdict code'), text);
  assert.ok(priorAttempts({ idea: 'copy the best wallets', platform: 'new_tokens', action: 'copy_trader' }).what_happened.length > 0);
});
test('income that is not from trades gets no trading finding', () => {
  assert.deepEqual(checkClaim({ mechanism: 'sells a course on bots', platform: 'none', action: 'sell_or_teach', claim_kind: 'other_income', profit_usd: 3000 }).what_happened, []);
});
test('a pair of market and trade gives one finding or none', () => {
  const known = new Set(PLATFORMS.flatMap((p) => ACTIONS.map((a) => `${p}/${a}`))), used = loadFacts().flatMap((f) => f.pairs);
  assert.ok(used.length > 0 && used.every((p) => known.has(p)));
  assert.equal(new Set(used).size, used.length, 'two findings claim the same pair');
  assert.match(factFor('prediction_market', 'copy_trader')[0]!.fact, /Polymarket/);
  assert.deepEqual(factFor('not_named', 'unclear'), []);
  assert.deepEqual(checkClaim({ mechanism: 'a bot made money', profit_usd: 900 }).what_happened, []);
});
test('an idea gets up to three findings of its own market and trade', () => {
  const by = new Map(loadFacts().map((x) => [x.id, x]));
  const r = factsFor('new_tokens', 'copy_trader', 'copy the best pump.fun wallets with a bot');
  assert.equal(r.length, 3);
  for (const x of r) assert.ok(by.get(x.id)!.scope.actions.includes('copy_trader'), x.id);
  assert.equal(r[0]!.id, factFor('new_tokens', 'copy_trader')[0]!.id);
  assert.deepEqual(factsFor('none', 'explainer', 'selling handmade chairs'), []);
});
