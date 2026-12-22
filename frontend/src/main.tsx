import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Chart } from './Chart';
import { money, signedMoney } from './types';
import type { Replay, Strategy, Side } from './types';
import './style.css';

const presets: Record<Strategy, string> = {
  quick: '3 / 7 periods',
  classic: '5 / 12 periods',
  slow: '8 / 18 periods',
};
const apiMode = import.meta.env.VITE_REPLAY_SOURCE === 'api';

function PlayIcon({ playing }: { playing: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" width="14" height="14" fill="currentColor">
      {playing ? <path d="M3 2h3.5v12H3zm6.5 0H13v12H9.5z" /> : <path d="M4 2l9 6-9 6z" />}
    </svg>
  );
}

function reason(side: Side, replay: Replay) {
  return (
    replay.fastWindow +
    '-period average crossed ' +
    (side === 'buy' ? 'above' : 'below') +
    ' the ' +
    replay.slowWindow +
    '-period average'
  );
}

const openingCursor = (replay: Replay) => Math.min(58, replay.ticks.length - 1);

function Dashboard({
  replay,
  strategy,
  changeStrategy,
}: {
  replay: Replay;
  strategy: Strategy;
  changeStrategy: (strategy: Strategy) => void;
}) {
  const [cursor, setCursor] = useState(openingCursor(replay));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [tab, setTab] = useState<'fills' | 'signals'>('fills');
  const [markers, setMarkers] = useState(true);
  const notesRef = useRef<HTMLDialogElement>(null);
  const end = replay.ticks.length - 1;
  const tick = replay.ticks[cursor];
  const observations = replay.ticks.slice(0, cursor + 1);
  const fills = observations.filter((row) => row.fill);
  const signals = observations.filter((row) => row.signal);
  const pnl = tick.equityCents - replay.initialCashCents;
  const change = tick.priceCents - replay.ticks[0].priceCents;
  useEffect(() => {
    if (!playing) return;
    if (cursor >= end) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setCursor(cursor + 1), 900 / speed);
    return () => window.clearTimeout(timer);
  }, [playing, cursor, end, speed]);

  function seek(next: number) {
    setPlaying(false);
    setCursor(next);
  }
  function togglePlay() {
    if (cursor === end) setCursor(0);
    setPlaying(!playing);
  }
  const rows = (tab === 'fills' ? fills : signals).slice().reverse();
  const date = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(replay.sessionDate + 'T12:00:00Z'));
  return (
    <>
      <header className="mast">
        <div className="mast-inner">
          <div className="brand">
            <img src="./symbol.svg" alt="" width="31" height="31" />
            Market Replay
          </div>
          <span className="mast-rule" />
          <span className="mast-detail">Paper trading</span>
          <button
            className="notes-button"
            onClick={() => {
              setPlaying(false);
              notesRef.current?.showModal();
            }}
          >
            Session notes
          </button>
        </div>
      </header>
      <main>
        <div className="title-row">
          <div>
            <h1>
              {replay.company} <span>{replay.symbol}</span>
            </h1>
            <div className="dateline">
              {date} · {replay.intervalMinutes}-minute simulation data
            </div>
          </div>
          <div className="session-clock">
            <span>Replay clock</span>
            <strong>
              {tick.time} <small>ET</small>
            </strong>
          </div>
        </div>
        <section className="metrics" aria-label="Portfolio at current observation">
          <Metric label="Paper equity" value={money(tick.equityCents)} />
          <Metric label="Session P&L" value={signedMoney(pnl)} color={pnl >= 0 ? 'positive' : 'negative'} />
          <Metric label="Available cash" value={money(tick.cashCents)} />
          <Metric label="Position" value={String(tick.shares)} suffix="shares" />
        </section>
        <div className="workspace">
          <section className="panel">
            <div className="quote">
              <h2>Share price</h2>
              <strong>{money(tick.priceCents)}</strong>
              <span className={change >= 0 ? 'positive' : 'negative'}>{signedMoney(change)} from open</span>
            </div>
            <Chart replay={replay} cursor={cursor} onSeek={seek} showSignals={markers} />
            <div className="legend">
              <span>
                <b className="key price" />
                Price
              </span>
              <span>
                <b className="key fast" />
                SMA {replay.fastWindow} {tick.fastCents === null ? '—' : money(tick.fastCents)}
              </span>
              <span>
                <b className="key slow" />
                SMA {replay.slowWindow} {tick.slowCents === null ? '—' : money(tick.slowCents)}
              </span>
              <label>
                <input
                  type="checkbox"
                  checked={markers}
                  onChange={(event) => setMarkers(event.target.checked)}
                />
                Signal &amp; fill markers
              </label>
            </div>
          </section>
          <aside className="panel controls">
            <h2>Replay controls</h2>
            <label className="field" htmlFor="strategy">
              Moving-average windows
            </label>
            <select
              id="strategy"
              value={strategy}
              onChange={(event) => {
                setPlaying(false);
                changeStrategy(event.target.value as Strategy);
              }}
            >
              {(Object.keys(presets) as Strategy[]).map((name) => (
                <option key={name} value={name}>
                  {presets[name]}
                </option>
              ))}
            </select>
            <div className="control-row">
              <span>Playback speed</span>
              <div className="seg" role="group" aria-label="Playback speed">
                {[1, 2, 4].map((value) => (
                  <button aria-pressed={speed === value} key={value} onClick={() => setSpeed(value)}>
                    {value}×
                  </button>
                ))}
              </div>
            </div>
            <div className="slider-label">
              <label htmlFor="timeline">Timeline</label>
              <span>
                {cursor + 1} / {end + 1}
              </span>
            </div>
            <input
              className="slider"
              id="timeline"
              type="range"
              min={0}
              max={end}
              value={cursor}
              onChange={(event) => seek(+event.target.value)}
              aria-valuetext={
                tick.time +
                ' Eastern, ' +
                money(tick.priceCents) +
                ' per share, sample ' +
                (cursor + 1) +
                ' of ' +
                (end + 1)
              }
              style={{
                background:
                  'linear-gradient(to right, var(--lime) ' +
                  (cursor / end) * 100 +
                  '%, #354240 ' +
                  (cursor / end) * 100 +
                  '%)',
              }}
            />
            <div className="range-labels">
              <span>{replay.ticks[0].time}</span>
              <span>{replay.ticks[end].time} ET</span>
            </div>
            <div className="transport">
              <button className="play" onClick={togglePlay}>
                <PlayIcon playing={playing} />
                {playing ? 'Pause' : cursor === end ? 'Replay day' : 'Play'}
              </button>
              <button className="step" disabled={cursor === end} onClick={() => seek(cursor + 1)}>
                Step <span aria-hidden="true">›|</span>
              </button>
            </div>
            <button className="reset" onClick={() => seek(0)}>
              Reset to open
            </button>
          </aside>
        </div>
        <section className="panel executions">
          <div className="records-head">
            <h2>Execution log</h2>
            <div className="tabs" role="group" aria-label="Log view">
              <button aria-pressed={tab === 'fills'} onClick={() => setTab('fills')}>
                Fills <span>{fills.length}</span>
              </button>
              <button aria-pressed={tab === 'signals'} onClick={() => setTab('signals')}>
                Signals <span>{signals.length}</span>
              </button>
            </div>
          </div>
          <div className="table-scroll" role="region" aria-label="Execution history" tabIndex={0}>
            <table aria-label={tab === 'fills' ? 'Simulated fills' : 'Trading signals'}>
              <thead>
                <tr>
                  <th>Time (ET)</th>
                  <th>Side</th>
                  <th>{tab === 'fills' ? 'Shares' : 'Order status'}</th>
                  <th>{tab === 'fills' ? 'Fill price' : 'Signal price'}</th>
                  <th>{tab === 'fills' ? 'Signal source' : 'Trigger'}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const event = tab === 'fills' ? row.fill! : row.signal!;
                  const status = row.signal?.status;
                  return (
                    <tr key={row.time}>
                      <td>{row.time}</td>
                      <td>
                        <span className={'side ' + event.side}>{event.side}</span>
                      </td>
                      <td>
                        {tab === 'fills'
                          ? row.fill!.shares
                          : status === 'queued'
                            ? 'Queued at signal'
                            : status === 'at_target'
                              ? 'Position unchanged'
                              : 'Session ended'}
                      </td>
                      <td>{money(row.priceCents)}</td>
                      <td className="rationale">
                        {tab === 'fills' ? row.fill!.signalTime + ' · ' : ''}
                        {reason(event.side, replay)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && (
            <div className="empty">
              {tab === 'fills'
                ? 'No fills yet. Advance the timeline to see the next simulated order.'
                : 'No crossovers yet. A signal needs two moving averages and a change in their order.'}
            </div>
          )}
        </section>
        <footer>
          Prices in USD <span>·</span> New York time
        </footer>
      </main>
      <dialog
        aria-labelledby="notes-heading"
        ref={notesRef}
        onClick={(event) => {
          if (event.target === event.currentTarget) notesRef.current?.close();
        }}
      >
        <div className="dialog-head">
          <h2 id="notes-heading">Session notes</h2>
          <button aria-label="Close session notes" onClick={() => notesRef.current?.close()}>
            ×
          </button>
        </div>
        <p>
          Atlas Instruments is fictional. Each session uses the same {replay.ticks.length} prices. The replay
          starts at {replay.ticks[openingCursor(replay)].time} ET. Reset to {replay.ticks[0].time} ET to watch
          the full session.
        </p>
        <h3>Strategy</h3>
        <p>
          Once both simple moving averages are ready, a crossover above the longer average signals a buy. A
          crossover below signals a sell. A tie keeps the previous direction.
        </p>
        <h3>Accounting</h3>
        <p>
          The account starts with {money(replay.initialCashCents)}. Each qualifying buy takes {replay.lotSize}{' '}
          shares. A sell closes the position. Orders fill at the next observed price, with no fees or
          slippage. Open positions are valued at the last visible price.
        </p>
        <p>Diamonds mark signals. Green upward and coral downward triangles mark buy and sell fills.</p>
        <p className="sub">
          {apiMode
            ? 'The FastAPI server supplies simulations from the C++ engine.'
            : 'This static edition reads precomputed traces from the same C++ engine as the API.'}
        </p>
      </dialog>
    </>
  );
}

function Metric({
  label,
  value,
  suffix,
  color = '',
}: {
  label: string;
  value: string;
  suffix?: string;
  color?: string;
}) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong className={color}>
        {value}
        {suffix && <small>{suffix}</small>}
      </strong>
    </div>
  );
}

function App() {
  const [strategy, setStrategy] = useState<Strategy>('classic');
  const [replay, setReplay] = useState<Replay | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    const url = apiMode
      ? '/api/replays/' + strategy
      : import.meta.env.BASE_URL + 'replays/' + strategy + '.json';
    fetch(url, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('Replay unavailable');
        return response.json();
      })
      .then((data) => {
        if (!controller.signal.aborted) setReplay(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [strategy, attempt]);
  if (error)
    return (
      <main className="load">
        <h1>Replay unavailable</h1>
        <p>The session data could not be loaded.</p>
        <button onClick={() => setAttempt(attempt + 1)}>Retry</button>
      </main>
    );
  if (!replay)
    return (
      <main className="load" aria-busy="true">
        Loading session…
      </main>
    );
  return <Dashboard replay={replay} strategy={strategy} changeStrategy={setStrategy} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
