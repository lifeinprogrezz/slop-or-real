import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkClaim, type CheckClaimInput } from '../../mcp/src/core/check_claim.ts';

type Post = { id: string; url: string; period: string | null; views: number; agent: string; start_usd: number; end_usd: number; trades: number; wins: number; check: CheckClaimInput; verdict: string };
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const posts: Post[] = JSON.parse(read('../../data/real-posts.json')).posts;
const html = read('../public/index.html');
const n0 = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 0 });

test('the card, the claim, the mark and its line show the numbers of the data file for each post, and no other text', () => {
  const text = (x: string) => x.replace(/<br>/g, ' | ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const all = (re: RegExp) => [...html.matchAll(re)].map((m) => m[1]!);
  const slots = all(/(<li class="slot".*?<\/li>)/g), claims = all(/<p class="claim">(.*?)<\/p>/g);
  const facts = all(/<span class="fact">(.*?)<\/span>/g), marks = all(/<button type="button" class="tick" aria-label="([^"]*)"/g);
  assert.deepEqual([posts.length, slots.length, claims.length, facts.length, marks.length], [11, 11, 11, 11, 11]);
  posts.forEach((p, k) => {
    const x = n0(p.end_usd / p.start_usd), views = `${n0(p.views)} views`, inTime = p.period ? ` in ${p.period}` : '';
    const money = `$${n0(p.start_usd)} to $${n0(p.end_usd)}`, how = `${p.trades} trades, ${Math.round((100 * p.wins) / p.trades)}% wins by ${p.agent}`;
    const time = p.period ? `in ${p.period}` : 'time not said', slot = slots[k]!;
    assert.equal(text(slot), `${x}×the money${inTime} | ${views} | ${money} | ${how}`, p.id);
    assert.equal(text(claims[k]!), `${money} ${how}`, p.id);
    assert.equal(facts[k], `${x}×${p.period ? '' : ','} ${time}, ${views}`, p.id);
    assert.equal(marks[k], `${x}× the money, ${money}, ${time}, ${views}`, p.id);
    for (const part of [`data-n="${k + 1}"`, `data-id="${p.id}"`, `href="${p.url}"`, `aria-label="Post ${k + 1} of 11 on X, stamped Slop: ${x} times the money${inTime}. Open it on X."`]) {
      assert.ok(slot.includes(part), `${p.id}: ${part}`);
    }
  });
  // The picture for shared links shows the first post.
  assert.ok(html.includes(`og:image:alt" content="The question beside a card that says ${n0(posts[0]!.end_usd / posts[0]!.start_usd)} times the money, stamped Slop."`));
});

test('the checker gives the verdict of the data file, and the page names no author', () => {
  for (const p of posts) {
    assert.equal(checkClaim(p.check).verdict, p.verdict, p.id);
    assert.match(p.url, /^https:\/\/x\.com\/i\/status\/\d+$/);
  }
  // No author of a post is named. The one profile on the page is that of its maker.
  assert.doesNotMatch(html, /x\.com\/(?!i\/status\/|lifeinprogrezz\")/);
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
