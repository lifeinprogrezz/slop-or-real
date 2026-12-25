import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { lpBaseRates, lpBaseRatesText } from '../src/core/lp_base_rates.ts';
import { wordCount } from '../src/core/text.ts';
import type { BaseRates } from '../src/core/types.ts';

const data = JSON.parse(readFileSync(new URL('./fixtures/base-rates.json', import.meta.url), 'utf8')) as BaseRates;

test('exact cell', () => {
  const r = lpBaseRates({ venue: 'Meteora', life: 'under_1h' }, data);
  assert.equal(r.status, 'found');
  assert.equal(r.fallback, false);
  assert.equal(r.cell?.n_positions, 4000);
  assert.equal(r.nearest_parent, null);
});
test('a cell that is not published is no_evidence; the parent is apart and labelled', () => {
  const r = lpBaseRates({ venue: 'dlmm', month: '2026-11', life: 'under_1h', deposit_bucket: '1k_to_10k' }, data);
  assert.equal(r.status, 'no_evidence');
  assert.equal(r.cell, null);
  assert.equal(r.fallback, true);
  assert.equal(r.nearest_parent?.life, 'under_1h'); // life is kept before month and size
  assert.deepEqual(r.dropped, ['month', 'deposit_bucket']);
});
test('a cell under the floor is never served', () => {
  const r = lpBaseRates({ venue: 'orca', life: 'under_1h' }, data);
  assert.equal(r.status, 'no_evidence');
  assert.equal(r.nearest_parent, null);
});
test('a venue out of the census gives no_evidence, not the Meteora number', () => {
  const r = lpBaseRates({ venue: 'uniswap v3' }, data);
  assert.equal(r.status, 'no_evidence');
  assert.equal(r.nearest_parent, null);
});
test('the published table: Meteora, 1 day to 7 days', () => {
  const r = lpBaseRates({ venue: 'dlmm', life: '1d_to_7d' });
  assert.equal(r.cell?.share_below_holding_pct, 25.7);
  assert.equal(r.source, 'mcp/EVIDENCE.md#lp-base-rates');
  assert.equal(lpBaseRates({ venue: 'all' }).cell?.share_below_holding_pct, 30.9);
  assert.ok(wordCount(lpBaseRatesText(r)) < 350);
});
