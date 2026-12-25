export const wordCount = (s: string): number => s.split(/\s+/).filter(Boolean).length;
export const round2 = (x: number): number => { const r = Math.round(x * 100) / 100; return r === 0 ? 0 : r; };
export const usd = (x: number): string => `${x < 0 ? '-' : x > 0 ? '+' : ''}${Math.abs(x).toFixed(2)} USD`;
export const span = (r: { low: number; high: number }): string =>
  r.low === r.high ? usd(r.low) : `${usd(r.low)} to ${usd(r.high)}`;

/** Joins parts in order and leaves out each part that would pass the word limit. */
export function fit(parts: string[], limit = 330): string {
  const out: string[] = [];
  let n = 0, cut = 0;
  for (const p of parts) {
    const w = wordCount(p);
    if (n + w > limit) { cut += 1; continue; }
    out.push(p);
    n += w;
  }
  if (cut > 0) out.push(`(${cut} more in the structured answer.)`);
  return out.join('\n');
}
