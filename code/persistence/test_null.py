#!/usr/bin/env python3
"""Tests of code/persistence/null.py (E37 pre-registration §8). The matching, the terciles, Holm and the t bound use
the standard library. The permutation and the bootstrap need numpy and skip without it
(run with python3)."""
import os
import sys
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import null as N  # noqa: E402

try:
    import numpy  # noqa: F401
    HAVE_NP = True
except ImportError:
    HAVE_NP = False


def op(k, score, ct, cl, v=0.0):
    return {"key": k, "score": score, "ct": ct, "cluster": cl, "value": v}


class TopDecile(unittest.TestCase):
    def test_ceil_and_ties(self):
        ops = [op(f"o{i:02d}", 1.0, 1, "c") for i in range(11)]
        top = N.top_decile(ops)
        self.assertEqual([o["key"] for o in top], ["o00", "o01"])          # ceil(1.1) = 2, ties by key
        ops[5]["score"] = 2.0
        self.assertEqual([o["key"] for o in N.top_decile(ops)], ["o05", "o00"])


class Terciles(unittest.TestCase):
    def test_bounds(self):
        t = N.terciles({f"o{i}": float(i) for i in range(1, 10)})
        self.assertEqual([t[f"o{i}"] for i in range(1, 10)], [1, 1, 1, 2, 2, 2, 3, 3, 3])
        self.assertEqual(N.terciles({"a": 5.0}), {"a": 1})


class Match(unittest.TestCase):
    def test_cell_then_fallbacks(self):
        ops = [op("t1", 9, 9, "X"), op("t2", 8, 9, "Y"),
               op("c1", 1, 9, "X"), op("c2", 1, 1, "Z"), op("c3", 1, 1, "Z")] + \
              [op(f"f{i}", 0, 1, "Z") for i in range(15)]
        pairs, fb = N.match(N.top_decile(ops), ops)
        got = {p["target"]: (p["match"], p["level"]) for p in pairs}
        self.assertEqual(got["t1"], ("c1", "cell"))                       # same tercile and cluster
        self.assertEqual(got["t2"][1], "no_cluster")                       # no Y in its tercile: drop the cluster
        self.assertIn(got["t2"][0], {"t1"})                                # only t1 is left in tercile 3
        self.assertEqual(fb, {"cell": 1, "no_cluster": 1, "style": 0, "unmatched": 0})

    def test_seeded_first_free_candidate(self):
        ops = [op("t1", 9, 5, "X"), op("t2", 9, 5, "X")] + [op(f"c{i}", 0, 5, "X") for i in range(18)]
        pairs, _ = N.match(N.top_decile(ops), ops)
        self.assertEqual(len(pairs), 2)
        self.assertNotEqual(pairs[0]["match"], pairs[1]["match"])
        self.assertNotIn(pairs[0]["match"], {"t1"})
        again, _ = N.match(N.top_decile(ops), list(reversed(ops)))
        self.assertEqual(pairs, again)


class Holm(unittest.TestCase):
    def test_step_down(self):
        self.assertEqual(N.holm({"a": 0.01, "b": 0.04, "c": 0.03}, 0.05), {"a": True, "b": False, "c": False})
        self.assertEqual(N.holm({"a": 0.01, "b": 0.02}, 0.05), {"a": True, "b": True})


class TBound(unittest.TestCase):
    def test_t_bound(self):
        lo, hi = N.t_bounds([1.0, 2.0, 3.0, 4.0], 0.95)
        self.assertAlmostEqual(lo, 2.5 - 2.353363 * (1.290994 / 2), places=4)
        self.assertAlmostEqual(hi, 2.5 + 2.353363 * (1.290994 / 2), places=4)


@unittest.skipUnless(HAVE_NP, "numpy is not in this python")
class Streams(unittest.TestCase):
    def setUp(self):
        self.ops = [op(f"o{i:03d}", float(i % 37), float(i % 11) + 1, "XY"[i % 2], float((i * 7919) % 13) - 6)
                    for i in range(300)]

    def test_no_edge_on_shuffled_labels(self):
        r = N.run(self.ops, "S4", "A", "key1", permutations=1999, resamples=999)
        self.assertEqual(r["n_top"], 30)
        self.assertGreater(r["p"], 0.05)          # the values do not depend on the score
        self.assertEqual(r["generator"], N.GENERATOR)
        again = N.run(self.ops, "S4", "A", "key1", permutations=1999, resamples=999)
        self.assertEqual(r, again)               # same seeds, same answer

    def test_known_edge(self):
        for o in self.ops:
            o["value"] = 100.0 if o["score"] >= 34 else 0.0
        r = N.run(self.ops, "S4", "A", "key1", permutations=1999, resamples=999)
        self.assertAlmostEqual(r["stat"], sum(p["value"] - p["match_value"] for p in r["pairs"]) / r["n_pairs"])
        self.assertGreater(r["stat"], 50)
        self.assertEqual(r["p"], 1 / 2000)
        self.assertGreater(r["lower_95"], 0)

    def test_all_equal(self):
        for o in self.ops:
            o["value"] = 1.0
        r = N.run(self.ops, "S4", "A", "key1", permutations=999, resamples=99)
        self.assertEqual(r["stat"], 0.0)
        self.assertEqual(r["p"], 1.0)

    def test_k4_upper(self):
        for o in self.ops:
            o["value"] = -50.0 if o["score"] >= 34 else 0.0
        r = N.run(self.ops, "S1", "A", "key1", permutations=99, resamples=999, kill_level=1 - 0.10 / 4)
        self.assertLess(r["upper_kill"], 0)
        self.assertEqual(r["bootstrap_object"], "K4|S1|A|key1")

    def test_default_resamples(self):
        """Red team finding F1 (2026-12-12): a K4 run with no resamples given uses KILL_RESAMPLES (99,999, pre-
        registration §8), a null run uses RESAMPLES (9,999)."""
        k = N.run(self.ops, "S1", "A", "key1", permutations=99, kill_level=1 - 0.10 / 4)
        self.assertEqual(k["resamples"], N.KILL_RESAMPLES)
        r = N.run(self.ops, "S1", "A", "key1", permutations=99)
        self.assertEqual(r["resamples"], N.RESAMPLES)


if __name__ == "__main__":
    unittest.main()
