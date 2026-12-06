import json
import subprocess
import unittest

from server.replay import ROOT, STRATEGIES, run_replay


class ReplayTests(unittest.TestCase):
    def test_fixtures_match_engine(self):
        for strategy in STRATEGIES:
            with self.subTest(strategy=strategy):
                path = ROOT / "frontend/public/replays" / (strategy + ".json")
                self.assertEqual(run_replay(strategy), json.loads(path.read_text()))

    def test_accounting_and_order_timing(self):
        for strategy in STRATEGIES:
            replay = run_replay(strategy)
            ticks = replay["ticks"]
            self.assertEqual(len(ticks), 78)
            self.assertEqual(ticks[0]["time"], "09:30")
            self.assertEqual(ticks[-1]["time"], "15:55")
            cash, shares = replay["initialCashCents"], 0
            fills = 0
            for index, tick in enumerate(ticks):
                if fill := tick["fill"]:
                    previous = ticks[index - 1]
                    self.assertEqual(fill["signalTime"], previous["time"])
                    self.assertEqual(previous["signal"], {"side": fill["side"], "status": "queued"})
                    quantity = fill["shares"] * (1 if fill["side"] == "buy" else -1)
                    shares += quantity
                    cash -= quantity * tick["priceCents"]
                    fills += 1
                self.assertEqual((cash, shares), (tick["cashCents"], tick["shares"]))
                self.assertGreaterEqual(cash, 0)
                self.assertIn(shares, (0, replay["lotSize"]))
                self.assertEqual(tick["equityCents"], cash + shares * tick["priceCents"])
            self.assertGreater(fills, 0)

    def test_invalid_order_of_observations(self):
        result = subprocess.run([ROOT / "build/replay", "2", "3"],
                                input="time,price_cents\n10:00,1500\n09:55,1499\n",
                                capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("increasing", result.stderr)

    def test_signal_and_next_price_independently(self):
        data = "time,price_cents\n09:30,103\n09:35,102\n09:40,101\n09:45,104\n09:50,106\n"
        result = subprocess.run([ROOT / "build/replay", "1", "2"], input=data,
                                capture_output=True, check=True, text=True)
        ticks = json.loads(result.stdout)["ticks"]
        self.assertEqual(ticks[3]["signal"], {"side": "buy", "status": "queued"})
        self.assertIsNone(ticks[3]["fill"])
        self.assertEqual(ticks[4]["fill"]["signalTime"], "09:45")
        self.assertEqual(ticks[4]["cashCents"], 2500000 - 1060)
