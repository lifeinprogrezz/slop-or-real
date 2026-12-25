import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadAttempts, loadBaseRates, loadGaps } from '../src/core/data.ts';

const evidence = readFileSync(new URL('../EVIDENCE.md', import.meta.url), 'utf8');
const anchors = new Set([...evidence.matchAll(/^### (.+)$/gm)].map((m) => m[1]!.trim()));
const rows = [...loadGaps(), ...loadAttempts(), { id: 'base-rates', source: loadBaseRates().source }];

test('every source is a paragraph of EVIDENCE.md, and every paragraph has a user', () => {
  const used = new Set<string>(['your-own-numbers']);
  for (const r of rows) {
    const m = /^mcp\/EVIDENCE\.md#([a-z0-9-]+)$/.exec(r.source);
    assert.ok(m, `${r.id}: ${r.source}`);
    assert.ok(anchors.has(m[1]!), `${r.id}: no paragraph ${m[1]}`);
    used.add(m[1]!);
  }
  assert.ok(anchors.has('your-own-numbers'));
  for (const a of anchors) assert.ok(used.has(a), `unused paragraph ${a}`);
});
test('ids are unique', () => {
  for (const set of [loadGaps(), loadAttempts()]) assert.equal(new Set(set.map((r) => r.id)).size, set.length);
});
test('25 to 45 attempts, each with a caveat and a cause', () => {
  const a = loadAttempts();
  assert.ok(a.length >= 25 && a.length <= 45, `${a.length}`);
  for (const x of a) assert.ok(x.caveat.length > 20 && x.killed_by.length > 10, x.id);
});
test('a scenario row is never measured, and a computed row has a range', () => {
  for (const g of loadGaps()) {
    if (g.id.startsWith('crowd-liquidity')) assert.equal(g.kind, 'scenario');
    if (g.effect === 'multiplier' || g.effect === 'capital_share') {
      assert.ok(g.range && g.range[0] <= g.range[1], g.id);
      if (g.value !== null) assert.ok(g.value >= g.range[0] && g.value <= g.range[1], g.id);
    }
  }
});
test('traps stay visible: ZEC, one rule on one pool, and the ratio that goes the other way', () => {
  const g = new Map(loadGaps().map((x) => [x.id, x]));
  assert.match(g.get('hourly-liquidity-any-hold')!.caveat, /ZEC/);
  assert.match(g.get('hedge-sign-flip-example')!.scope, /one rule.*one pool/i);
  assert.match(g.get('dlmm-one-bin-fill')!.caveat, /1\.43/);
});
