import json
import os
import subprocess
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STRATEGIES = {"quick": (3, 7), "classic": (5, 12), "slow": (8, 18)}


@lru_cache(maxsize=len(STRATEGIES))
def run_replay(strategy: str) -> dict:
    fast, slow = STRATEGIES[strategy]
    executable = os.getenv("REPLAY_BINARY", str(ROOT / "build" / "replay"))
    with (ROOT / "data" / "session.csv").open("rb") as prices:
        result = subprocess.run([executable, str(fast), str(slow)], stdin=prices,
                                capture_output=True, check=True, timeout=5)
    return {
        "symbol": "ALTS", "company": "Atlas Instruments", "sessionDate": "2025-03-18",
        "timeZone": "America/New_York", "intervalMinutes": 5, "synthetic": True,
        "strategy": strategy, **json.loads(result.stdout)
    }
