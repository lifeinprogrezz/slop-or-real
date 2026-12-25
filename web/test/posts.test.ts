import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkClaim, type CheckClaimInput } from '../../mcp/src/core/check_claim.ts';

type Post = { id: string; url: string; period: string | null; views: number; agent: string; start_usd: number; end_usd: number; trades: number; wins: number; check: CheckClaimInput; verdict: string };
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const posts: Post[] = JSON.parse(read('../../data/real-posts.json')).posts;
const html = read('../public/index.html');
const n0 = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 0 });

test('the title, the sheet and the row of each post have the numbers of the data file', () => {
  const prints = [...html.matchAll(/<div class="print"[^>]*>(.*?)<\/div>/g)]
    .map((m) => m[1]!.replace(/<\/[^>]+>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
  const sheets = [...html.matchAll(/<li class="slot"(.*?)<\/li>/g)].map((m) => m[1]!);
  const rows = [...html.matchAll(/<tr data-n[^>]*>(.*?)<\/tr>/g)].map((m) => m[1]!);
  assert.deepEqual([posts.length, prints.length, sheets.length, rows.length], [11, 11, 11, 11]);
  posts.forEach((p, k) => {
    const wins = Math.round((100 * p.wins) / p.trades), s = n0(p.start_usd), e = n0(p.end_usd), x = n0(p.end_usd / p.start_usd);
    assert.equal(prints[k]!.replace(/[“”]/g, '').replace(/\s+/g, ' ').trim(), `$ ${s} to $ ${e} ${p.trades} trades, ${wins} % wins by ${p.agent}`);
    for (const part of [`aria-label="${x}× the money, $${s} to $${e}"`, `>${x}×<`, p.period ? `</span>${p.period}<` : '>time not said<', `>${n0(p.views)}<`]) {
      assert.ok(rows[k]!.includes(part), `${p.id}: ${part}`);
    }
    for (const part of [`data-id="${p.id}"`, `href="${p.url}"`, `>${x}<i>×</i>`, `>${n0(p.views)} views<`, p.period ? `the money<br>in ${p.period}<` : 'the money<']) {
      assert.ok(sheets[k]!.includes(part), `${p.id}: ${part}`);
    }
  });
});

test('the checker gives the verdict of the data file, and the page names no author', () => {
  for (const p of posts) {
    assert.equal(checkClaim(p.check).verdict, p.verdict, p.id);
    assert.match(p.url, /^https:\/\/x\.com\/i\/status\/\d+$/);
  }
  // No author of a post is named. The one profile on the page is that of its maker.
  assert.doesNotMatch(html, /x\.com\/(?!i\/status\/|en\/privacy|lifeinprogrezz\")/);
});

test('the page itself holds no frame and no address of X: the script adds the posts one by one', () => {
  assert.doesNotMatch(html, /<iframe|platform\.twitter\.com|twimg\.com/);
});

test('every address of the page and of llms.txt has the same origin, and no text to copy waits for a script', () => {
  const steps = readFileSync(new URL('../public/llms.txt', import.meta.url), 'utf8');
  const origin = html.match(/og:url" content="(https:\/\/[^/"]+)\/"/)![1]!;
  const found = [...(html + steps).matchAll(/(https:\/\/[^\s"<>/]+)\/(?:mcp|llms\.txt|og\.png)\b/g)].map((m) => m[1]);
  assert.ok(found.length >= 8);
  assert.deepEqual([...new Set(found)], [origin]);
  assert.doesNotMatch(html, /\{url\}/);
});
