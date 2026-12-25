// Nothing private may enter mcp/ or skill/. See SPEC.md, "Never in this repo".
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const SKIP = new Set(['node_modules', 'package-lock.json', '__pycache__']);
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    SKIP.has(e.name) ? [] : e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]);

const RULES: [string, RegExp][] = [
  ['EVM address or hash', /0x[0-9a-fA-F]{40,}/],
  ['Solana address', /(?<![A-Za-z0-9])(?=[1-9A-HJ-NP-Za-km-z]*\d)(?=[1-9A-HJ-NP-Za-km-z]*[A-Z])(?=[1-9A-HJ-NP-Za-km-z]*[a-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![A-Za-z0-9])/],
  ['IPv4 address', /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])/],
  ['e-mail', /[\w.+-]+@[\w-]+\.[a-z]{2,}/i],
  ['home path', /(?:\/home\/|\/Users\/|C:\\Users\\)[a-z]/i],
  ['private session link', /claude\.ai\/(?:code|chat)/i],
];

test('the patterns catch what they must catch', () => {
  // Built from parts, so that this file does not match its own patterns.
  const bad = ['0x' + 'aB'.repeat(20), 'So1' + 'Ab2'.repeat(11), [10, 1, 2, 3].join('.'), 'a' + '@' + 'b.com', '/ho' + 'me/user', 'claude' + '.ai/code/x'];
  RULES.forEach(([name, re], i) => assert.match(bad[i]!, re, name));
});

test('no address, IP, e-mail or home path in mcp/ and skill/', () => {
  const hits: string[] = [];
  const all = [...files(join(root, 'mcp')), ...files(join(root, 'skill'))];
  assert.ok(all.length > 15);
  for (const f of all) {
    readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
      for (const [name, re] of RULES) if (re.test(l)) hits.push(`${relative(root, f)}:${i + 1} ${name}`);
    });
  }
  assert.deepEqual(hits, []);
});
