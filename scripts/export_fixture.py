"""Compile the C++ engine and publish its actual responses for static hosting."""
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from server.replay import STRATEGIES, run_replay  # noqa: E402


def main():
    build = ROOT / "build"
    build.mkdir(exist_ok=True)
    binary = build / "replay"
    subprocess.run([os.environ.get("CXX", "c++"), "-std=c++17", "-O2", "-Wall", "-Wextra",
                    "-pedantic", str(ROOT / "engine/main.cpp"), "-o", str(binary)], check=True)
    os.environ["REPLAY_BINARY"] = str(binary)
    output = ROOT / "frontend/public/replays"
    output.mkdir(parents=True, exist_ok=True)
    for strategy in STRATEGIES:
        payload = run_replay(strategy)
        (output / f"{strategy}.json").write_text(json.dumps(payload, separators=(",", ":")) + "\n")
        print(f"{strategy}: {len(payload['ticks'])} observations")


if __name__ == "__main__":
    main()
