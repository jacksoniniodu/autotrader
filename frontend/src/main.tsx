import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { attachCommands, type Command } from './commands';
import { Chart } from './Chart';
import { money, signedMoney } from './types';
import type { Replay, Strategy, Side, Tick } from './types';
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

function equityPath(ticks: Tick[], initial: number) {
  const values = ticks.map((t) => t.equityCents - initial);
  const range = Math.max(1, ...values.map(Math.abs));
  return values
    .map(
      (v, i) => (i ? 'L' : 'M') + (i * 250) / Math.max(1, values.length - 1) + ' ' + (28 - (v * 25) / range),
    )
    .join(' ');
}

function downloadSession(replay: Replay, observations: Tick[]) {
  const dollars = (v: number | null) => (v === null ? '' : (v / 100).toFixed(2));
  const data = [
    [
      'Time ET',
      'Price USD',
      'SMA ' + replay.fastWindow,
      'SMA ' + replay.slowWindow,
      'Signal',
      'Status',
      'Fill',
      'Filled shares',
      'Position',
      'Cash USD',
      'Equity USD',
    ],
    ...observations.map((t) => [
      t.time,
      dollars(t.priceCents),
      dollars(t.fastCents),
      dollars(t.slowCents),
      t.signal?.side,
      t.signal?.status,
      t.fill?.side,
      t.fill?.shares,
      t.shares,
      dollars(t.cashCents),
      dollars(t.equityCents),
    ]),
  ];
  const link = document.createElement('a');
  link.download =
    replay.symbol + '-' + replay.sessionDate + '-sma-' + replay.fastWindow + '-' + replay.slowWindow + '.csv';
  link.href = URL.createObjectURL(
    new Blob([data.map((row) => row.join(',')).join('\r\n')], { type: 'text/csv' }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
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
  const [hover, setHover] = useState<number | null>(null);
  const notesRef = useRef<HTMLDialogElement>(null);
  const end = replay.ticks.length - 1;
  const tick = replay.ticks[cursor];
  const observations = replay.ticks.slice(0, cursor + 1);
  const fills = observations.filter((row) => row.fill);
  const signals = observations.filter((row) => row.signal);
  const pnl = tick.equityCents - replay.initialCashCents;
  const selected = hover !== null && hover <= cursor ? replay.ticks[hover] : tick;
  const change = selected.priceCents - replay.ticks[0].priceCents;
  const nextEvent = replay.ticks.findIndex((t, i) => i > cursor && (t.signal || t.fill));
  const finished = cursor === end;
  const completeTrades = fills.filter((t) => t.fill?.side === 'sell').length;
  const gain = pnl >= 0 ? 'positive' : 'negative';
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
    setHover(null);
    setCursor(next);
  }
  function togglePlay() {
    if (cursor === end) setCursor(0);
    setPlaying(!playing);
  }
  const trigger = useRef<HTMLButtonElement>(null);
  const actions = useRef<Command[]>([]);
  useEffect(() => {
    actions.current = [
      {
        label: finished ? 'Replay day' : 'Play',
        hint: finished ? 'Restart at the opening price' : 'Resume the replay clock',
        run: () => {
          if (finished) setCursor(0);
          setPlaying(true);
        },
      },
      ...(nextEvent < 0
        ? []
        : [{ label: 'Next event', hint: 'Jump to the next signal or fill', run: () => seek(nextEvent) }]),
      ...(!finished
        ? [{ label: 'Finish day', hint: 'Show closing equity and all executions', run: () => seek(end) }]
        : []),
      { label: 'Reset to open', hint: 'Return to the first price', run: () => seek(0) },
      {
        label: 'Change strategy',
        hint: 'Choose moving-average windows',
        run: () => document.getElementById('strategy')?.focus(),
      },
      {
        label: 'View signals',
        hint: 'Inspect crossovers in the execution log',
        run: () => {
          setTab('signals');
          document.getElementById('signals')?.focus();
        },
      },
      {
        label: 'Export CSV',
        hint: 'Download prices and trades through this tick',
        run: () => downloadSession(replay, observations),
      },
      {
        label: 'Session notes',
        hint: 'Read the simulation assumptions',
        run: () => notesRef.current?.showModal(),
      },
    ];
  });
  useEffect(
    () =>
      attachCommands(
        trigger.current!,
        () => actions.current,
        () => setPlaying(false),
      ),
    [],
  );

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
          <span className="date">{date}</span>
          <button
            ref={trigger}
            className="command-trigger"
            type="button"
            aria-label="Quick actions"
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+k Meta+k"
            title="Find an action"
          >
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="10" cy="10" r="7" />
              <path d="m15 15 6 6" />
            </svg>
            <kbd></kbd>
          </button>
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
        <div className="workspace">
          <section aria-label="Instrument and replay" className="market">
            <div className="title-row">
              <div>
                <h1>
                  <span>{replay.symbol}</span> {replay.company}
                </h1>
                <div className="dateline">Simulated · {replay.intervalMinutes} min · USD</div>
              </div>
              <div className="session-clock">
                <span>{finished ? 'Complete' : playing ? 'Playing' : 'Paused'}</span>
                <strong>{tick.time} ET</strong>
              </div>
            </div>
            <div className="quote">
              <strong>{money(selected.priceCents)}</strong>
              <span className={change >= 0 ? 'positive' : 'negative'}>{signedMoney(change)} from open</span>
              {selected !== tick && <span className="inspect">Inspecting {selected.time} ET</span>}
            </div>
            <div className="legend">
              <span>
                <b className="key price" />
                Price
              </span>
              <span>
                <b className="key fast" />
                SMA {replay.fastWindow} {selected.fastCents === null ? '—' : money(selected.fastCents)}
              </span>
              <span>
                <b className="key slow" />
                SMA {replay.slowWindow} {selected.slowCents === null ? '—' : money(selected.slowCents)}
              </span>
              <label>
                <input
                  type="checkbox"
                  checked={markers}
                  onChange={(event) => setMarkers(event.target.checked)}
                />
                Trade markers
              </label>
            </div>
            <Chart
              replay={replay}
              cursor={cursor}
              hover={hover}
              setHover={setHover}
              onSeek={seek}
              showSignals={markers}
            />
            <input
              id="timeline"
              type="range"
              aria-label="Timeline"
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
            />
            <div className="transport">
              <button className="play" onClick={togglePlay}>
                <PlayIcon playing={playing} />
                {playing ? 'Pause' : finished ? 'Replay day' : 'Play'}
              </button>
              <button title="Advance by one price" disabled={finished} onClick={() => seek(cursor + 1)}>
                Step
              </button>
              <button
                title="Jump to the next signal or fill"
                disabled={nextEvent < 0}
                onClick={() => seek(nextEvent)}
              >
                Next event
              </button>
              <div className="seg" role="group" aria-label="Playback speed">
                {[1, 2, 4].map((value) => (
                  <button aria-pressed={speed === value} key={value} onClick={() => setSpeed(value)}>
                    {value}×
                  </button>
                ))}
              </div>
              <button className="reset" onClick={() => seek(0)}>
                Reset to open
              </button>
              <button
                title="Show closing equity and all trades"
                className="finish"
                disabled={finished}
                onClick={() => seek(end)}
              >
                Finish day
              </button>
            </div>
          </section>
          <aside className="account">
            <h2 role="status">{finished ? 'Session complete' : 'Paper account'}</h2>
            <div className="balance">
              <span>{finished ? 'Closing equity' : 'Equity'}</span>
              <strong>{money(tick.equityCents)}</strong>
              <svg
                className={gain}
                viewBox="0 0 250 56"
                role="img"
                aria-label="Account performance relative to starting equity"
              >
                <path d="M0 28H250" stroke="#657285" strokeDasharray="3 4" />
                <path
                  d={equityPath(observations, replay.initialCashCents)}
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <Metric label="Session P&L" value={signedMoney(pnl)} color={gain} />
            <Metric label="Available cash" value={money(tick.cashCents)} />
            <Metric label="Position" value={String(tick.shares)} suffix="shares" />
            {finished && (
              <div className="summary">
                <Metric
                  label="Account return"
                  value={((100 * pnl) / replay.initialCashCents).toFixed(3) + '%'}
                  color={gain}
                />
                <p>
                  {completeTrades} closed {completeTrades === 1 ? 'trade' : 'trades'} from {fills.length}{' '}
                  fills. {tick.shares ? 'Open shares are valued at the last price.' : 'No shares left open.'}
                </p>
              </div>
            )}
            <div className="strategy">
              <label htmlFor="strategy">Moving-average crossover</label>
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
              <p>
                {finished
                  ? 'Switch windows to compare results at the close.'
                  : 'Buy ' +
                    replay.lotSize +
                    ' shares when the fast average crosses above the slow one. Sell on the reverse.'}
              </p>
            </div>
          </aside>
        </div>
        <section className="panel executions">
          <div className="records-head">
            <h2>Execution log</h2>
            <div className="tabs" role="group" aria-label="Log view">
              <button aria-pressed={tab === 'fills'} onClick={() => setTab('fills')}>
                Fills <span>{fills.length}</span>
              </button>
              <button id="signals" aria-pressed={tab === 'signals'} onClick={() => setTab('signals')}>
                Signals <span>{signals.length}</span>
              </button>
            </div>
            <button
              className="export"
              onClick={() => downloadSession(replay, observations)}
              title="Download all observations through the replay clock"
            >
              Export CSV
            </button>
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
                      <td>
                        <button
                          className="jump"
                          aria-label={'Seek to ' + row.time}
                          onClick={() => {
                            seek(replay.ticks.indexOf(row));
                            document.getElementById('timeline')?.focus({ preventScroll: true });
                            window.scrollTo(0, 0);
                          }}
                        >
                          {row.time}
                        </button>
                      </td>
                      <td>
                        <span className={'side ' + event.side}>{event.side}</span>
                      </td>
                      <td>
                        {tab === 'fills'
                          ? row.fill!.shares
                          : status === 'queued'
                            ? observations.find((t) => t.fill?.signalTime === row.time)
                              ? 'Filled'
                              : 'Queued'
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
        <footer>{date} · New York time · Select a time in the log to revisit it.</footer>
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
          {replay.company} is fictional. Each session uses the same {replay.ticks.length} prices. The replay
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
  const [loaded, setLoaded] = useState<{ strategy: Strategy; replay: Replay } | null>(null);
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
        if (!controller.signal.aborted) setLoaded({ strategy, replay: data });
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
  if (!loaded)
    return (
      <main className="load" aria-busy="true">
        Loading session…
      </main>
    );
  return (
    <>
      {strategy !== loaded.strategy && (
        <div className="loading" role="status">
          Loading strategy…
        </div>
      )}
      <Dashboard replay={loaded.replay} strategy={loaded.strategy} changeStrategy={setStrategy} />
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
