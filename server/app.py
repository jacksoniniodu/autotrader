from contextlib import asynccontextmanager
from pathlib import Path
import os

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from .replay import ROOT, STRATEGIES, run_replay


@asynccontextmanager
async def lifespan(app):
    # Warm up all three bounded, immutable traces. Fail at startup if the binary is missing.
    for strategy in STRATEGIES:
        run_replay(strategy)
    yield


app = FastAPI(title="Market Replay", version="1.0.0", lifespan=lifespan)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/replays/{strategy}")
def trace(strategy: str):
    if strategy not in STRATEGIES:
        raise HTTPException(404, "Available strategies: quick, classic, slow")
    return run_replay(strategy)


web = Path(os.getenv("REPLAY_WEB", str(ROOT / "frontend" / "dist")))
if web.is_dir():
    app.mount("/", StaticFiles(directory=web, html=True), name="dashboard")
