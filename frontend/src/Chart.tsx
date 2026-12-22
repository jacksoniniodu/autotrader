import { useEffect, useRef, useState } from 'react';
import type { Replay } from './types';
import { money } from './types';

type Series = 'priceCents' | 'fastCents' | 'slowCents';
interface Props {
  replay: Replay;
  cursor: number;
  hover: number | null;
  setHover: (i: number | null) => void;
  onSeek: (index: number) => void;
  showSignals: boolean;
}

export function Chart({ replay, cursor, onSeek, showSignals, hover, setHover }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(780);

  useEffect(() => {
    const node = wrap.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(200, entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const height = width < 460 ? 220 : 315;
  const left = 5,
    right = width - 56,
    top = 22,
    bottom = height - 28;
  const ticks = replay.ticks;
  const visible = ticks.slice(0, cursor + 1);
  const cursorTick = ticks[cursor];
  const prices = visible.map((tick) => tick.priceCents);
  const lo = Math.floor((Math.min(...prices) - 35) / 50) * 50;
  const hi = Math.ceil((Math.max(...prices) + 35) / 50) * 50;
  const x = (i: number) => left + ((right - left) * i) / (ticks.length - 1);
  const y = (cents: number) => top + ((bottom - top) * (hi - cents)) / (hi - lo);
  function path(field: Series) {
    let line = '';
    visible.forEach((tick, i) => {
      const cents = tick[field];
      if (cents !== null) line += (line ? 'L' : 'M') + x(i).toFixed(2) + ' ' + y(cents).toFixed(2);
    });
    return line;
  }
  const pricePath = path('priceCents');
  const focus = hover !== null && hover <= cursor ? hover : null;
  const chartTick = focus === null ? null : ticks[focus];
  const last = ticks.length - 1;
  const intervals = width < 335 ? 2 : width < 490 ? 3 : width < 700 ? 4 : 6;
  const labelIndices = Array.from({ length: intervals + 1 }, (_, i) =>
    i === intervals ? last : Math.round((last * i) / intervals / 6) * 6,
  );
  const tooltipLeft = focus === null ? 0 : Math.min(Math.max(1, x(focus) - 62), width - 125);
  function indexAt(event: React.PointerEvent<SVGSVGElement> | React.MouseEvent<SVGSVGElement>) {
    const pixel = event.clientX - event.currentTarget.getBoundingClientRect().left;
    return Math.max(
      0,
      Math.min(ticks.length - 1, Math.round(((pixel - left) * (ticks.length - 1)) / (right - left))),
    );
  }
  return (
    <div ref={wrap} className="chart-canvas">
      <svg
        width="100%"
        height={height}
        viewBox={'0 0 ' + width + ' ' + height}
        role="img"
        aria-label={
          'Price and moving averages for ' +
          replay.symbol +
          ' through ' +
          cursorTick.time +
          ' Eastern. Use the replay slider to explore.'
        }
        onPointerMove={(event) => setHover(event.pointerType === 'touch' ? null : indexAt(event))}
        onPointerLeave={() => setHover(null)}
        onClick={(event) => onSeek(indexAt(event))}
      >
        <defs>
          <linearGradient id="pricewash" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#56e5cc" stopOpacity=".18" />
            <stop offset="1" stopColor="#56e5cc" stopOpacity=".006" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((i) => {
          const price = hi - (i / 4) * (hi - lo);
          return (
            <g key={i}>
              <line className="grid" x1={left} x2={right} y1={y(price)} y2={y(price)} />
              <text
                className="axis"
                opacity={Math.abs(y(price) - y(cursorTick.priceCents)) < 18 ? 0 : 1}
                x={width - 2}
                y={y(price) + 4}
                textAnchor="end"
              >
                {(price / 100).toFixed(2)}
              </text>
            </g>
          );
        })}
        {labelIndices.map((i) => (
          <g key={i}>
            <line className="grid vertical" x1={x(i)} x2={x(i)} y1={top} y2={bottom} />
            <text
              className="axis"
              x={x(i)}
              y={height - 5}
              textAnchor={i === 0 ? 'start' : i === last ? 'end' : 'middle'}
            >
              {ticks[i].time}
            </text>
          </g>
        ))}
        <path
          d={pricePath + 'L' + x(cursor) + ' ' + bottom + 'L' + left + ' ' + bottom + 'Z'}
          fill="url(#pricewash)"
        />
        <path d={path('slowCents')} className="line line-slow" />
        <path d={path('fastCents')} className="line line-fast" />
        <path d={pricePath} className="line line-price" />
        {showSignals &&
          visible.map((tick, i) => (
            <g key={i}>
              {tick.signal && (
                <rect
                  x={x(i) - 3}
                  y={y(tick.priceCents) - 3}
                  width="6"
                  height="6"
                  transform={'rotate(45 ' + x(i) + ' ' + y(tick.priceCents) + ')'}
                  fill="#111b1b"
                  stroke="#f0efe7"
                  strokeWidth="1.4"
                >
                  <title>
                    {tick.time}: {tick.signal.side} signal
                  </title>
                </rect>
              )}
              {tick.fill && (
                <g transform={'translate(' + x(i) + ' ' + y(tick.priceCents) + ')'}>
                  <title>
                    {tick.time}: {tick.fill.side} {tick.fill.shares} at {money(tick.priceCents)}
                  </title>
                  <path
                    d={tick.fill.side === 'buy' ? 'M0 4l-5.5 9h11z' : 'M0 -4l-5.5 -9h11z'}
                    fill={tick.fill.side === 'buy' ? '#bef897' : '#ff9e90'}
                  />
                </g>
              )}
            </g>
          ))}
        <line
          x1={x(cursor)}
          x2={width - 54}
          y1={y(cursorTick.priceCents)}
          y2={y(cursorTick.priceCents)}
          stroke="#50e3ca"
          strokeDasharray="3 4"
        />
        <rect x={width - 54} y={y(cursorTick.priceCents) - 10} width="54" height="20" rx="3" fill="#50e3ca" />
        <text
          x={width - 27}
          y={y(cursorTick.priceCents) + 4}
          textAnchor="middle"
          fontSize="12"
          fontFamily="monospace"
          fill="#0b1727"
        >
          {(cursorTick.priceCents / 100).toFixed(2)}
        </text>
        <line className="current-line" x1={x(cursor)} x2={x(cursor)} y1={top} y2={bottom} />
        <circle
          cx={x(cursor)}
          cy={y(cursorTick.priceCents)}
          r="5"
          strokeWidth="2"
          stroke="#11211b"
          fill="#50e3ca"
        />
        {focus !== null && chartTick && (
          <g pointerEvents="none">
            <line x1={x(focus)} x2={x(focus)} y1={top} y2={bottom} stroke="#aec2df" />
            <circle cx={x(focus)} cy={y(chartTick.priceCents)} r="4" fill="#fff" />
            <rect x={tooltipLeft} y="0" width="124" height="20" rx="4" fill="#314156" />
            <text className="tooltip-text" x={tooltipLeft + 62} y="14" textAnchor="middle">
              {chartTick.time} · {money(chartTick.priceCents)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
