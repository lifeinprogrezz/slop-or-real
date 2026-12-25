// Probabilistic and deflated Sharpe ratio, minimum track record (Bailey and López de Prado 2012, 2014).
// Every Sharpe ratio here is per period. Kurtosis is raw: a normal distribution has 3.

const EULER_GAMMA = 0.5772156649015329;

/** Standard normal CDF. Series near 0, continued fraction in the tail: error below 1e-12. */
export function normalCdf(z: number): number {
  if (z === Infinity) return 1;
  if (z === -Infinity) return 0;
  const a = Math.abs(z);
  const pdf = Math.exp(-0.5 * a * a) / Math.sqrt(2 * Math.PI);
  let upper: number;
  if (a < 3) {
    let term = a, sum = a;
    for (let k = 1; k < 200 && term > 1e-17 * sum; k++) { term *= (a * a) / (2 * k + 1); sum += term; }
    upper = 0.5 - pdf * sum;
  } else {
    let f = 0;
    for (let k = 60; k >= 1; k--) f = k / (a + f);
    upper = pdf / (a + f);
  }
  return z > 0 ? 1 - upper : upper;
}

/** Inverse of normalCdf by bisection: slow, exact enough, no table of constants to get wrong. */
export function normalInv(p: number): number {
  if (!(p > 0 && p < 1)) throw new Error("p must be between 0 and 1");
  if (p > 0.5) return -normalInv(1 - p);
  let lo = -40, hi = 0;
  for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (normalCdf(mid) < p) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

export function moments(x: readonly number[]): { mean: number; sd: number; skew: number; kurtosis: number } {
  const n = x.length;
  const mean = x.reduce((s, v) => s + v, 0) / n;
  let m2 = 0, m3 = 0, m4 = 0;
  for (const v of x) { const d = v - mean; m2 += d * d; m3 += d ** 3; m4 += d ** 4; }
  const sd = Math.sqrt(m2 / (n - 1));
  m2 /= n; m3 /= n; m4 /= n;
  return { mean, sd, skew: m2 > 0 ? m3 / m2 ** 1.5 : 0, kurtosis: m2 > 0 ? m4 / m2 ** 2 : 3 };
}

function sharpeSd(sr: number, skew: number, kurtosis: number): number {
  const v = 1 - skew * sr + ((kurtosis - 1) / 4) * sr * sr;
  if (!(v > 0)) throw new Error("skew and kurtosis do not fit together (the variance of the Sharpe ratio is 0)");
  return Math.sqrt(v);
}

/** Under 30 periods the measured skew and kurtosis are noise. They may lower the confidence, never raise it. */
export function safeShape(sr: number, n: number, skew: number, kurtosis: number): { skew: number; kurtosis: number } {
  if (kurtosis < 1 + skew * skew - 1e-9) throw new Error("skew and kurtosis do not fit together (kurtosis must be at least 1 + skew squared)");
  const v = 1 - skew * sr + ((kurtosis - 1) / 4) * sr * sr;
  return n < 30 && v < 1 + (sr * sr) / 2 ? { skew: 0, kurtosis: 3 } : { skew, kurtosis };
}

export function psr(sr: number, n: number, skew = 0, kurtosis = 3, sr0 = 0): number {
  return normalCdf(((sr - sr0) * Math.sqrt(n - 1)) / sharpeSd(sr, skew, kurtosis));
}

export function minTrackRecord(sr: number, skew = 0, kurtosis = 3, sr0 = 0, conf = 0.95): number {
  if (sr <= sr0) return Infinity;
  return 1 + sharpeSd(sr, skew, kurtosis) ** 2 * (normalInv(conf) / (sr - sr0)) ** 2;
}

/** Expected best Sharpe of n independent rules with no edge. */
export function expectedMaxSharpe(n: number, variance: number): number {
  if (n < 2) return 0;
  return Math.sqrt(variance) * ((1 - EULER_GAMMA) * -normalInv(1 / n) + EULER_GAMMA * -normalInv(1 / (n * Math.E)));
}
