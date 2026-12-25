"""PRO-7 twin: the kill bound of K2 and K5 (E38 pre-registration §8 and §9, manifest O1, O3, §9.3).

The number at a grid point is a ratio, the weighted mean net per ledger cycle: θ = Σ_d S_d ÷ Σ_d W_d. S_d is the sum of
w × net over the cycles of day d, and W_d the sum of the weights w (the inverse draw share). At each valid point the bound
is the one-sided upper bound at the level 1 − α ÷ V, V = the count of valid points of that kill, period and delay row. It
is the widest of three:

- day-block bootstrap: draw the days with replacement;
- two-way bootstrap: draw the token clusters and the days, each on its own. A cycle weighs (draws of its cluster) ×
  (draws of its day). A draw with no weight is drawn again;
- Student-t on the days: z_d = S_d − θ × W_d, SE = √(D ÷ (D − 1) × Σ z_d²) ÷ Σ W_d, bound = θ + t(level, D − 1) × SE.

The kill fires only if the bound is at or below 0 at every valid point. Generator: numpy.random.Generator(PCG64), seeded by
the 64-bit seed rule (`code/persistence/seed.py`), seeds `bootstrap-day-block` and `bootstrap-two-way`, object id
`<kill>|<period>|mean-net-per-cycle|K=<K>|N=<N>`. The percentile is `numpy.quantile` with its default (linear) method,
as K1. The Student-t functions use the standard library only. The bootstraps need numpy (see the README).
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import seed  # noqa: E402

RESAMPLES = 99_999  # manifest O3: a kill bootstrap
ALPHA = {"K2": 0.0333, "K5": 0.0333, "K3": 0.10, "K8": 0.10}  # manifest O3
STAT = "mean-net-per-cycle"


# ---- Student-t, standard library ---------------------------------------------------------------------------------
def _betacf(a, b, x):
    """Continued fraction of the incomplete beta function (modified Lentz)."""
    tiny, eps = 1e-300, 1e-16
    qab, qap, qam = a + b, a + 1.0, a - 1.0
    c, d = 1.0, 1.0 - qab * x / qap
    d = 1.0 / (d if abs(d) > tiny else tiny)
    h = d
    for m in range(1, 1000):
        m2 = 2 * m
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        d = 1.0 / (d if abs(d) > tiny else tiny)
        c = 1.0 + aa / c
        c = c if abs(c) > tiny else tiny
        h *= d * c
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        d = 1.0 / (d if abs(d) > tiny else tiny)
        c = 1.0 + aa / c
        c = c if abs(c) > tiny else tiny
        de = d * c
        h *= de
        if abs(de - 1.0) < eps:
            return h
    raise ArithmeticError("incomplete beta: no convergence")


def betainc(a, b, x):
    """The regularized incomplete beta function I_x(a, b)."""
    if x <= 0.0:
        return 0.0
    if x >= 1.0:
        return 1.0
    ln = math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b) + a * math.log(x) + b * math.log1p(-x)
    if x < (a + 1.0) / (a + b + 2.0):
        return math.exp(ln) * _betacf(a, b, x) / a
    return 1.0 - math.exp(ln) * _betacf(b, a, 1.0 - x) / b


def t_cdf(t, df):
    tail = 0.5 * betainc(df / 2.0, 0.5, df / (df + t * t))
    return 1.0 - tail if t >= 0 else tail


def t_ppf(p, df):
    """The p quantile of Student's t with df degrees of freedom (bisection to 1e-13)."""
    if not 0.0 < p < 1.0:
        raise ValueError("p is in (0, 1)")
    if p < 0.5:
        return -t_ppf(1.0 - p, df)
    lo, hi = 0.0, 1.0
    while t_cdf(hi, df) < p:
        hi *= 2.0
    for _ in range(200):
        mid = (lo + hi) / 2.0
        if t_cdf(mid, df) < p:
            lo = mid
        else:
            hi = mid
        if hi - lo < 1e-13 * max(1.0, hi):
            break
    return (lo + hi) / 2.0


def student_t(days, level):
    """days: [(S_d, W_d)]. Returns θ, SE, the upper bound at `level` and the one-sided p of θ ≤ 0."""
    D = len(days)
    sw = sum(w for _, w in days)
    theta = sum(s for s, _ in days) / sw
    if D < 2:
        return {"theta": theta, "se": None, "upper": math.inf, "p": 1.0, "df": D - 1}
    z2 = sum((s - theta * w) ** 2 for s, w in days)
    se = math.sqrt(D / (D - 1) * z2) / sw
    if se == 0:
        return {"theta": theta, "se": 0.0, "upper": theta, "p": 0.0 if theta > 0 else 1.0, "df": D - 1}
    return {"theta": theta, "se": se, "upper": theta + t_ppf(level, D - 1) * se,
            "p": 1.0 - t_cdf(theta / se, D - 1), "df": D - 1}


# ---- the bound of one grid point -----------------------------------------------------------------------------------
def object_id(kill, period, K, N):
    return f"{kill}|{period}|{STAT}|K={K}|N={N}"


def cells(rows):
    """rows: dicts with day, cluster, net (USD) and w. Returns the days, the clusters and the cell sums S and W."""
    days = sorted({x["day"] for x in rows})
    cl = sorted({x["cluster"] for x in rows})
    S, W = {}, {}
    for x in rows:
        k = (x["cluster"], x["day"])
        S[k] = S.get(k, 0.0) + x["w"] * x["net"]
        W[k] = W.get(k, 0.0) + x["w"]
    return days, cl, S, W


def bound(rows, oid, level, resamples=RESAMPLES, batch=5000):
    """The widest of the three upper bounds at `level` for the ratio θ of one grid point, and the p values of §9."""
    import numpy as np
    days, cl, Sc, Wc = cells(rows)
    di, ci = {d: i for i, d in enumerate(days)}, {c: i for i, c in enumerate(cl)}
    S = np.zeros((len(cl), len(days)))
    W = np.zeros((len(cl), len(days)))
    for (c, d), v in Sc.items():
        S[ci[c], di[d]] = v
        W[ci[c], di[d]] = Wc[(c, d)]
    sd, wd = S.sum(0), W.sum(0)
    t = student_t(list(zip(sd.tolist(), wd.tolist())), level)
    out = {"object_id": oid, "n": len(rows), "days": len(days), "clusters": len(cl), "theta": t["theta"],
           "level": level, "resamples": resamples, "generator": "numpy.random.Generator(PCG64)",
           "numpy": np.__version__, "seed_day_block": seed.seed64("bootstrap-day-block", oid),
           "seed_two_way": seed.seed64("bootstrap-two-way", oid), "upper_t": t["upper"], "se_t": t["se"],
           "p_t": t["p"]}
    g = np.random.Generator(np.random.PCG64(out["seed_day_block"]))
    nd, pd = len(days), [1 / len(days)] * len(days)
    r_day = []
    for b0 in range(0, resamples, batch):
        md = g.multinomial(nd, pd, size=min(batch, resamples - b0))
        r_day.append((md @ sd) / (md @ wd))
    r_day = np.concatenate(r_day)
    g2 = np.random.Generator(np.random.PCG64(out["seed_two_way"]))
    nc, pc = len(cl), [1 / len(cl)] * len(cl)
    r_two, redraws = [], 0
    for b0 in range(0, resamples, batch):
        k = min(batch, resamples - b0)
        mc = g2.multinomial(nc, pc, size=k)
        md = g2.multinomial(nd, pd, size=k)
        den = ((mc @ W) * md).sum(1)
        while (den == 0).any():
            bad = np.where(den == 0)[0]
            redraws += len(bad)
            mc[bad] = g2.multinomial(nc, pc, size=len(bad))
            md[bad] = g2.multinomial(nd, pd, size=len(bad))
            den = ((mc @ W) * md).sum(1)
        r_two.append(((mc @ S) * md).sum(1) / den)
    r_two = np.concatenate(r_two)
    out["upper_day_block"] = float(np.quantile(r_day, level))
    out["upper_two_way"] = float(np.quantile(r_two, level))
    out["two_way_redraws"] = redraws
    out["upper"] = max(out["upper_day_block"], out["upper_two_way"], out["upper_t"])
    out["p_day_block"] = (1 + int((r_day <= 0).sum())) / (resamples + 1)
    out["p"] = max(out["p_day_block"], out["p_t"])  # E38 §9: the larger of the day-block p and the Student-t p
    return out


def kill(points, kill_id, period, resamples=RESAMPLES):
    """points: {(K, N): rows} of the VALID grid points of one kill, period and delay row (grey points left out by the
    caller). V = len(points). Fires only if the upper bound is at or below 0 at every valid point. With no valid point
    the kill reads "not shown"."""
    V = len(points)
    if V == 0:
        return {"kill": kill_id, "period": period, "V": 0, "fires": False, "verdict": "not shown", "points": {}}
    level = 1.0 - ALPHA[kill_id] / V
    res = {f"K={K}|N={N}": bound(rows, object_id(kill_id, period, K, N), level, resamples)
           for (K, N), rows in sorted(points.items(), key=lambda kv: (kv[0][0], str(kv[0][1])))}
    fires = all(r["upper"] <= 0 for r in res.values())
    p_claim = min(1.0, V * min(r["p"] for r in res.values()))  # E38 §9: Bonferroni over the valid points
    return {"kill": kill_id, "period": period, "V": V, "level": level, "fires": fires,
            "verdict": "fires" if fires else "does not fire", "p_claim": p_claim, "points": res}
