#!/usr/bin/env python3
"""E37 null (pre-registration 2026-12-08-e37-prereg.md §8, Push 1 inputs §6): the top decile, the matched random set,
the permutation p value, the pair bootstrap and Student-t bounds, the K4 upper bound and Holm.

Library only: keys.py gives each qualified operator of a style its rank score, its rank-window capital-time in the
style, its main token cluster and its judge-window key value (an absent operator scores 0). Nothing here reads data.

Readings that the texts leave open (choices, the harder reading for a pass, written in the Push 1 inputs report):
- Tercile: boundaries q1 and q2 are the sorted capital-times at index ceil(n/3) - 1 and ceil(2n/3) - 1 of the
  qualified operators of the style. Tercile 1 if ct <= q1, 2 if ct <= q2, else 3.
- Candidates of the matched set: every qualified operator of the cell except the target. Another top-decile
  operator can be a candidate (it pulls the matched mean up, so a pass is harder). Targets in rank order. Order of
  the candidates of one target: seed `e37-matched`, key "target|candidate". The first candidate that no earlier target
  took. Fallback: drop the token cluster, then the tercile. A target with no free candidate in the style is unmatched,
  counted, and leaves the statistic.
- Permutation: inside each final match cell (its level and its cell), the target values are replaced by the values
  of distinct operators drawn from the cell. The matched values stay. 99,999 permutations, seed `permutation-null`,
  object id `E37|<style>|<origin>|<key>`. p = (1 + count of permuted statistics >= observed) / (permutations + 1).
- Bootstrap: resample the pairs with replacement, the mean difference. 9,999 resamples, seed `bootstrap-two-way`,
  object id as the permutation. A K4 bound: 99,999 resamples, object id `K4|<style>|<origin>|<key>`. The bound is the
  wider of the bootstrap percentile and the Student-t bound on the pair differences.
Generator: numpy PCG64 seeded with seed.seed64 ( code/persistence/kill.py).
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "twin"))
import seed  # noqa: E402
from kill import t_ppf  # noqa: E402

GENERATOR = "numpy.random.PCG64"
PERMUTATIONS, RESAMPLES, KILL_RESAMPLES = 99_999, 9_999, 99_999
LEVELS = ("cell", "no_cluster", "style")


def top_decile(ops):
    """The first ceil(0.10 n) operators by rank score (descending), ties by key in ASCII order."""
    ranked = sorted(ops, key=lambda o: (-o["score"], o["key"]))
    return ranked[:-(-len(ranked) // 10)]


def terciles(ct):
    """{key: capital-time} -> {key: 1, 2 or 3}."""
    v = sorted(ct.values())
    n = len(v)
    q1, q2 = v[-(-n // 3) - 1], v[-(-2 * n // 3) - 1]
    return {k: 1 if x <= q1 else 2 if x <= q2 else 3 for k, x in ct.items()}


def _cell(o, ter, level):
    if level == "cell":
        return (ter[o["key"]], o["cluster"])
    if level == "no_cluster":
        return (ter[o["key"]],)
    return ()


def match(targets, ops):
    """targets in rank order, ops = all qualified operators of the style. Return (pairs, fallback counts)."""
    ter = terciles({o["key"]: o["ct"] for o in ops})
    by = {o["key"]: o for o in ops}
    groups = {lv: {} for lv in LEVELS}
    for o in ops:
        for lv in LEVELS:
            groups[lv].setdefault(_cell(o, ter, lv), []).append(o["key"])
    taken, pairs, fb = set(), [], {lv: 0 for lv in LEVELS}
    fb["unmatched"] = 0
    for t in targets:
        for lv in LEVELS:
            c = _cell(t, ter, lv)
            cand = [k for k in groups[lv][c] if k != t["key"] and k not in taken]
            if cand:
                keys = seed.order("e37-matched", [f"{t['key']}|{k}" for k in cand])
                m = keys[0].split("|", 1)[1]
                taken.add(m)
                pairs.append({"target": t["key"], "match": m, "level": lv, "cell": list(c),
                              "value": t["value"], "match_value": by[m]["value"]})
                fb[lv] += 1
                break
        else:
            fb["unmatched"] += 1
    return pairs, fb


def holm(pvals, alpha):
    """{name: p} -> {name: rejected} by the Holm step-down rule."""
    out = {k: False for k in pvals}
    m = len(pvals)
    for i, (k, p) in enumerate(sorted(pvals.items(), key=lambda kv: (kv[1], kv[0]))):
        if p > alpha / (m - i):
            break
        out[k] = True
    return out


def t_bounds(d, level):
    """The one-sided Student-t lower and upper bounds of the mean of d at the given level."""
    n = len(d)
    mu = sum(d) / n
    sd = math.sqrt(sum((x - mu) ** 2 for x in d) / (n - 1)) if n > 1 else float("inf")
    h = t_ppf(level, n - 1) * sd / math.sqrt(n) if n > 1 else float("inf")
    return mu - h, mu + h


def run(ops, style, origin, key, permutations=PERMUTATIONS, resamples=None, kill_level=None, batch=1000):
    """The §8 numbers of one style, origin and key. ops: qualified operators of the style with key, score, ct,
    cluster and value. kill_level: the K4 level 1 - 0.10 / S; then the bootstrap uses the K4 object id and
    KILL_RESAMPLES unless resamples is given lower for a test. With no kill_level: RESAMPLES.
    (Fixed 2026-12-12, red team finding F1: before, the K4 run used RESAMPLES = 9,999.)"""
    import numpy as np
    if resamples is None:
        resamples = KILL_RESAMPLES if kill_level is not None else RESAMPLES
    top = top_decile(ops)
    pairs, fb = match(top, ops)
    d = np.array([p["value"] - p["match_value"] for p in pairs], dtype=float)
    stat = float(d.mean()) if len(d) else float("nan")
    obj = f"E37|{style}|{origin}|{key}"
    out = {"style": style, "origin": origin, "key": key, "n_ops": len(ops), "n_top": len(top), "n_pairs": len(pairs),
           "fallbacks": fb, "stat": stat, "generator": GENERATOR, "numpy": np.__version__,
           "permutation_object": obj, "seed_permutation": seed.seed64("permutation-null", obj), "pairs": pairs}
    # permutation inside the final match cells
    ter = terciles({o["key"]: o["ct"] for o in ops})
    pool = {}
    for o in ops:
        for lv in LEVELS:
            pool.setdefault((lv,) + _cell(o, ter, lv), []).append(o["value"])
    cells = {}
    for p in pairs:
        cells.setdefault((p["level"],) + tuple(p["cell"]), []).append(p)
    g = np.random.Generator(np.random.PCG64(out["seed_permutation"]))
    mvals = float(np.mean([p["match_value"] for p in pairs])) if pairs else 0.0
    ge, done = 0, 0
    while done < permutations:
        b = min(batch, permutations - done)
        tot = np.zeros(b)
        for c in sorted(cells):
            v = np.asarray(pool[c], dtype=float)
            k = len(cells[c])
            idx = np.argpartition(g.random((b, len(v))), k - 1, axis=1)[:, :k]
            tot += v[idx].sum(axis=1)
        ge += int(np.count_nonzero(tot / len(pairs) - mvals >= stat - 1e-12))
        done += b
    out["permutations"] = permutations
    out["p"] = (1 + ge) / (permutations + 1)
    # bootstrap and t bounds
    bobj = f"K4|{style}|{origin}|{key}" if kill_level is not None else obj
    out["bootstrap_object"] = bobj
    out["seed_bootstrap"] = seed.seed64("bootstrap-two-way", bobj)
    out["resamples"] = resamples
    g2 = np.random.Generator(np.random.PCG64(out["seed_bootstrap"]))
    means = np.empty(resamples)
    for i in range(0, resamples, batch):
        b = min(batch, resamples - i)
        means[i:i + b] = d[g2.integers(0, len(d), size=(b, len(d)))].mean(axis=1)
    lo_t, _ = t_bounds(d.tolist(), 0.95)
    out["lower_95_boot"] = float(np.quantile(means, 0.05))
    out["lower_95_t"] = lo_t
    out["lower_95"] = min(out["lower_95_boot"], lo_t)
    if kill_level is not None:
        _, up_t = t_bounds(d.tolist(), kill_level)
        out["kill_level"] = kill_level
        out["upper_kill_boot"] = float(np.quantile(means, kill_level))
        out["upper_kill_t"] = up_t
        out["upper_kill"] = max(out["upper_kill_boot"], up_t)
    return out
