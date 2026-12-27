// The only I/O of the core: read-only JSON files of this repo.
import { readFileSync } from 'node:fs';
import type { Attempt, BaseRates, Fact, Gap } from './types.ts';

const cache = new Map<string, unknown>();
function load<T>(name: string): T {
  if (!cache.has(name)) {
    cache.set(name, JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8')));
  }
  return cache.get(name) as T;
}
export const loadGaps = (): Gap[] => load('gaps');
export const loadAttempts = (): Attempt[] => load('attempts');
export const loadFacts = (): Fact[] => load('facts');
export const loadBaseRates = (): BaseRates => load('base-rates');

/** The three venues of the research. Any other name is null: out of scope, never a guess. */
export function venueKey(name: string): 'dlmm' | 'orca' | 'raydium' | 'solana_clmm' | null {
  const s = name.toLowerCase();
  if (/damm|dynamic amm|cpmm|amm ?v4|constant.product/.test(s)) return null;
  if (/dlmm|meteora/.test(s)) return 'dlmm';
  if (/orca|whirlpool/.test(s)) return 'orca';
  if (/raydium/.test(s)) return /clmm|concentrated/.test(s) || !/\bamm\b|standard|constant|legacy|launch/.test(s) ? 'raydium' : null;
  if (/solana/.test(s) && /clmm/.test(s)) return 'solana_clmm';
  return null;
}
