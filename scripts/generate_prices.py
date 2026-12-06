"""Recreate the fixed, synthetic five-minute price fixture. No external data."""
import math
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def generate():
    noise = random.Random(841)
    lines = ["time,price_cents"]
    for index in range(78):
        minute = 9 * 60 + 30 + 5 * index
        price = round(13_240 + 2.7 * index + 155 * math.sin(index / 6.8)
                      + 79 * math.sin(index / 3.5) + noise.randint(-20, 20))
        lines.append(f"{minute // 60:02d}:{minute % 60:02d},{price}")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    (ROOT / "data" / "session.csv").write_text(generate(), encoding="utf-8")
