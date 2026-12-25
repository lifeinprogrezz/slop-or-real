// Keeps the content security policy of vercel.json in step with the inline blocks of public/*.html.
// `node csp.ts` writes the policy. `node csp.ts --check` fails if it is old: the deploy runs it, so a stale policy never ships.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const hashes = (html: string, tag: 'script' | 'style'): string[] =>
  [...html.matchAll(new RegExp(`<${tag}(?![^>]*\\ssrc\\s*=)[^>]*>([\\s\\S]*?)</${tag}>`, 'gi'))]
    .map((m) => `'sha256-${createHash('sha256').update(m[1]!.replace(/\r\n?/g, '\n')).digest('base64')}'`);

export function policy(pages: string[]): string {
  const allow = (tag: 'script' | 'style') => [...new Set(["'self'", ...pages.flatMap((p) => hashes(p, tag))])].join(' ');
  return [
    "default-src 'none'", `script-src ${allow('script')}`, `style-src ${allow('style')}`, "img-src 'self' data:", "font-src 'self'",
    "connect-src 'self'", 'frame-src https://platform.twitter.com', "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
  ].join('; ');
}

/** A hash does not cover attributes: the browser blocks style="..." and onclick="...". */
export const blockedAttributes = (html: string): string[] =>
  html.replace(/<(script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi, '').match(/<[^>]*\s(?:style|on[a-z]+)\s*=[^>]*>/gi) ?? [];

if (import.meta.main) {
  const dir = join(import.meta.dirname, 'public');
  const pages = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.html')).map((f) => readFileSync(join(dir, f), 'utf8')) : [];
  const blocked = pages.flatMap(blockedAttributes);
  if (blocked.length > 0) {
    console.error(`The policy blocks inline attributes. Move them to the style or script block:\n${blocked.join('\n')}`);
    process.exit(1);
  }
  const file = join(import.meta.dirname, 'vercel.json');
  const old = readFileSync(file, 'utf8');
  const now = old.replace(/("key": "Content-Security-Policy", "value": )"[^"]*"/, (_, key: string) => key + JSON.stringify(policy(pages)));
  if (now === old) console.log('The policy is up to date.');
  else if (process.argv.includes('--check')) {
    console.error('The policy in vercel.json is old. Run: npm run csp');
    process.exit(1);
  } else {
    writeFileSync(file, now);
    console.log('The policy in vercel.json is new.');
  }
}
