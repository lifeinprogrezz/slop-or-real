export type Kind = 'measured' | 'estimate' | 'scenario';
export interface Range { low: number; high: number }

/** One row of data/gaps.json. */
export interface Gap {
  id: string;
  applies_to: string;
  effect: 'multiplier' | 'capital_share' | 'usd_example' | 'flag';
  /** What `value` and `range` count, in words. */
  unit: string;
  value: number | null;
  range: [number, number] | null;
  kind: Kind;
  n: string;
  scope: string;
  as_of: string;
  source: string;
  /** The finding in one or two sentences, for the answer text. */
  finding: string;
  /** What the caller can do to find this gap in his own test. */
  check: string;
  caveat: string;
}

/** One row of data/attempts.json. */
export interface Attempt {
  id: string;
  idea: string;
  keywords: string[];
  venue: string[];
  style: string;
  rule_date: string;
  verdict: string;
  killed_by: string;
  /** Variants that were tried, or null when the count is not known. */
  trials: number | null;
  numbers: string[];
  source: string;
  caveat: string;
}

export interface BaseRateCell {
  venue?: string;
  month?: string;
  life?: string;
  deposit_bucket?: string;
  n_positions: number;
  n_wallets: number;
  share_below_holding_pct: number;
  share_below_after_1_cent_pct?: number;
  share_below_after_10_cents_pct?: number;
  share_below_by_deposit_value_pct?: number;
  wallets_net_below_pct?: number;
  net_pct_of_deposit?: Record<'p5' | 'p25' | 'p50' | 'p75' | 'p95', number>;
  fees_over_loss?: number | null;
}
export interface BaseRates {
  as_of: string;
  period: [string, string];
  kind: Kind;
  source: string;
  scope: string;
  floor: { positions: number; wallets: number; max_wallet_share: number };
  caveats: string[];
  tables: Record<string, BaseRateCell[]>;
}

export interface EffectLine {
  id: string;
  what: string;
  effect_usd: Range;
  kind: 'measured' | 'estimate';
  source: string;
  as_of: string;
  scope: string;
  caveat: string;
}
export interface ScenarioLine {
  id: string;
  condition: string;
  effect_usd: Range;
  /** The claimed net with this one condition. Conditions are not added together. */
  net_usd: Range;
  kind: 'scenario';
  source: string;
  as_of: string;
  scope: string;
}
export interface SignFlip {
  line_id: string;
  from_usd: number;
  to_usd: Range;
  reach: 'whole_range' | 'part_of_range';
}
export interface Unchecked { id: string; text: string; source: string }

export interface StressTestResult {
  status: 'measured' | 'estimated' | 'arithmetic_only' | 'no_evidence';
  venue_family: 'solana_clmm' | 'solana_dlmm' | 'cross_venue' | 'out_of_scope';
  summary: string;
  claimed_net_usd: number;
  net_after_lines_usd: Range | null;
  lines: EffectLine[];
  sign_flips: SignFlip[];
  scenarios: ScenarioLine[];
  unchecked: Unchecked[];
  next_checks: string[];
}

/** One finding for a reader with no finance background. `mechanism` starts with the topic that it is about. */
export interface Fact {
  id: string; mechanism: string[]; keywords: string[]; fact: string; means: string; n: string;
  kind: 'measured' | 'sourced' | 'model'; caveat: string; source: string;
  /** 1 strong, 2 normal, 3 weak: how much it changes what a reader thinks. Our judgement. */
  rank: 1 | 2 | 3;
  /** The `platform/action` pairs of a post that this finding answers. One finding for each pair. */
  pairs: string[];
  /** The markets and trades of an idea for which this finding is near enough. */
  scope: { platforms: string[]; actions: string[] };
  /** The posts that it says something about, for the agent that picks. */
  fits: string;
}
