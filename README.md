# Market Replay

Market Replay is an educational paper-trading simulator for one fictional stock, Atlas Instruments (ALTS). Replay 78 five-minute observations, inspect the price and two moving averages, and follow each signal through to its simulated fill. All prices and trades are synthetic. No broker connection or account is needed.

[Open the live replay](https://trading-replay-ij.bonny-plume-4618.chatgpt.site/)

## Try the dashboard

Use **Reset to open** to start at 09:30 ET. Press **Step** to advance by five market minutes or **Play** to run continuously. Switch the moving-average windows, drag the timeline or click the chart to inspect a particular time. Choose **Next event** to pause at a signal or fill. The **Signals** and **Fills** tabs distinguish a decision from its execution. Select any time in the log to revisit that observation.

Open **Quick actions** with Cmd/Ctrl+K or the magnifying glass. The replay pauses while you search. Use the arrow keys and Enter to select an action, or Escape to close the menu.

**Finish day** shows closing equity, account return and completed trades. Switch the moving-average windows at the close to compare the same session. **Export CSV** saves the observations through the selected time, including prices, signals, fills and account balances.

## Run the complete app with Docker

From this directory, with Docker running:

```sh
docker build -t market-replay .
docker run --rm -p 8000:8000 market-replay
```

Open http://localhost:8000. The React dashboard calls FastAPI, which invokes the C++17 engine on startup and caches its three deterministic results. For hosting, deploy the Dockerfile from the repository root, expose the HTTP service at the platform's assigned `PORT`, and use `/api/health` for readiness. The app uses no database, credentials, or writable volumes.

## Run and test from source

Use Python 3.10+, a C++17 compiler named `c++` (or set `CXX`), and Node.js 22.12+. Run from a Linux/macOS terminal or WSL:

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python scripts/export_fixture.py
python -m unittest discover -s tests -v
cd frontend
npm ci
VITE_REPLAY_SOURCE=api npm run build
cd ..
python -m uvicorn server.app:app --host 127.0.0.1 --port 8000
```

The dashboard is served at http://localhost:8000. The health endpoint is `GET /api/health`; replay JSON is available at `GET /api/replays/quick`, `/api/replays/classic` or `/api/replays/slow`. Other strategy names return HTTP 404.

## Static hosting

The same dashboard also runs on a static host, including a GitHub Pages project path such as `/autotrader/`. The committed JSON files contain complete outputs from the native engine. Regenerate them with `python scripts/export_fixture.py` whenever the prices or engine change.

```sh
cd frontend
npm ci
npm run build
npm run preview
```

Open the local URL printed by Vite. Upload the **contents** of `frontend/dist/` to the static host. Keep the relative paths between `index.html`, `assets/`, `symbol.svg` and `replays/`. Leave `VITE_REPLAY_SOURCE` unset for this build.

For GitHub Pages with branch publishing, run the following in Git Bash or another POSIX shell from the repository root. This publishes a build under `docs/` on the existing main branch:

```sh
(cd frontend && npm ci && npm run build)
mkdir -p docs
cp -R frontend/dist/. docs/
touch docs/.nojekyll
git add docs
git commit -m "Publish Market Replay dashboard"
git push origin main
```

In the repository's **Settings → Pages**, select **Deploy from a branch**, **main** and **/docs**. GitHub shows the deployment URL when the build completes.

## Execution model

- The account starts with $25,000 in simulated cash. Money and fill prices are stored as integer cents.
- The short and long averages use the latest 3/7, 5/12 or 8/18 observations. The engine waits for both averages and a change in their relative order. A tie retains the previous ordering.
- An upward crossover queues 10 shares when flat. A downward crossover queues a sale of the open position. The fill uses the **next** observed price. A final-tick order expires, and a purchase exceeding available cash is rejected.
- Equity at each tick is cash plus shares multiplied by the visible price. The model excludes fees, slippage, margin and short selling.
- The session is fixed and deterministic. Scrubbing or playing to the same time yields the same portfolio state.

The implementation lives in `engine/main.cpp` (accounting and strategy), `server/` (FastAPI), `frontend/` (React and TypeScript), and `data/session.csv` (synthetic session inputs). The tests check all 234 captured snapshots, order timing, the accounting identity, invalid input and parity between API and static data.
