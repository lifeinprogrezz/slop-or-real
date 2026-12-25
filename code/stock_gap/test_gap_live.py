"""Tests of the pure functions of gap_live.py (D141 part A). Stdlib only, no network."""
import os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gap_live as g


class T(unittest.TestCase):
    def test_book_fill(self):
        lv = [(100.0, 1.0), (101.0, 2.0)]
        self.assertAlmostEqual(g.book_fill(lv, 1.0), 100.0)
        self.assertAlmostEqual(g.book_fill(lv, 2.0), 100.5)
        self.assertIsNone(g.book_fill(lv, 3.5))

    def test_gap_and_unit(self):
        # one UI unit = one share; one raw unit = mult shares (SNDK mult 8 after an 8-for-1 split)
        self.assertAlmostEqual(g.gap(101.0, 100.0), 0.01)
        self.assertIsNone(g.gap(None, 100.0))
        self.assertAlmostEqual(g.unit(6, 8.0), 125000.0)    # raw units per share
        # selling 1 share of SNDK = 125000 raw units for 100 USDC -> 100 a share
        self.assertEqual(g.jup_px(1, 100, {'in': 125000, 'out': 100_000_000}, g.unit(6, 8.0)), (1.0, 100.0))

    def test_seat1(self):
        # pool rich: sell 2 shares on chain at 101, buy at the broker at 100 -> 2 - gas - mint
        self.assertAlmostEqual(g.seat1_net(1, 2.0, 101.0, 100.0), 2.0 - g.GAS_USD - g.MINT_USD)
        # pool cheap: buy 2 shares at 99, sell at the broker at 100 -> 2 - gas
        self.assertAlmostEqual(g.seat1_net(-1, 2.0, 99.0, 100.0), 2.0 - g.GAS_USD)

    def test_seat4_round_trip(self):
        f = 1e-4
        entry = g.seat4_leg(-1, 10.0, 99.0, 100.0, f)      # buy tokens at 99, sell the perp at 100
        exit_ = g.seat4_leg(1, 10.0, 100.0, 100.0, f)      # sell tokens at 100, buy the perp at 100
        self.assertAlmostEqual(entry + exit_, 10.0 - 10 * 100 * f * 2 - g.GAS_USD)

    def test_jup_px(self):
        # sold 2 shares (raw 2e6 at 6 decimals) for 200 USDC -> 100 a share; bought 4 shares for 400 USD -> 100
        self.assertEqual(g.jup_px(1, 200, {'in': 2_000_000, 'out': 200_000_000}, 1e6), (2.0, 100.0))
        self.assertEqual(g.jup_px(-1, 400, {'in': 400_000_000, 'out': 4_000_000}, 1e6), (4.0, 100.0))

    def test_verdict(self):
        nets = {'A': [5.0] * 6, 'B': [1.0] * 6}
        v = g.verdict(nets, 48)
        self.assertEqual(v['n'], 12)
        self.assertTrue(v['pass'])                         # 36 - 0.87 > 0; without A: 6 - 0.87 > 0
        v = g.verdict({'A': [50.0] * 10, 'B': [-1.0] * 10}, 48)
        self.assertFalse(v['pass'])                        # without the best ticker the sum is below 0

    def test_edge_at_size(self):
        tk = {'decimals': 6}
        # bought 0.5 share with 50 USD -> 100 a share; reference 101 -> edge 1 %; the default size reads the same quote as 250 USD
        j = {'st': 200, 'in': 50_000_000, 'out': 500_000}
        self.assertAlmostEqual(g.edge_at(tk, -1, j, 101.0, 1.0, 50), 0.01)
        self.assertAlmostEqual(g.edge_at(tk, -1, j, 101.0, 1.0), 101.0 / 500.0 - 1)
        self.assertEqual(g.SIZES, (250, 500, 750, 1000))                 # the judged sizes of D141 stay as they are


if __name__ == '__main__':
    unittest.main()
