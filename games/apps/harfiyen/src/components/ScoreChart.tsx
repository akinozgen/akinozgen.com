import type { Table } from "@harfiyen/engine";
import { usePlayers } from "./players.tsx";
import { useState } from "react";
import { runningTotals } from "./Scores.tsx";

const W = 320;
const H = 150;
const PAD = { top: 14, right: 40, bottom: 16, left: 2 };
/** How far right of the line ends the labels start; a leader joins each to its dot when they were pushed apart. */
const LABEL_X = 11;
/** The least room between two end labels. */
const LABEL_GAP = 12;

/**
 * Where the end labels go: each at its line's end, pushed apart so none sits
 * on another, and kept inside the chart. `ys` in any order; the result in the same.
 */
export function spreadLabels(ys: readonly number[], gap: number = LABEL_GAP, low = 0, high = H): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y || a.i - b.i);
  const placed = order.map((o) => o.y);
  for (let k = 1; k < placed.length; k++) placed[k] = Math.max(placed[k], placed[k - 1] + gap);
  // Pushed off the bottom: everything shifts back up together.
  const over = placed[placed.length - 1] - high;
  if (over > 0) for (let k = 0; k < placed.length; k++) placed[k] -= over;
  for (let k = placed.length - 2; k >= 0; k--) placed[k] = Math.min(placed[k], placed[k + 1] - gap);
  const under = low - placed[0];
  if (under > 0) for (let k = 0; k < placed.length; k++) placed[k] += under;
  const out = [...ys];
  order.forEach((o, k) => (out[o.i] = placed[k]));
  return out;
}

/** Every running total turn by turn: who pulled ahead, and when. */
export function ScoreChart({ game }: { game: Table }): React.ReactElement {
  const players = usePlayers();
  const [at, setAt] = useState<number | null>(null);
  const totals = runningTotals(game);
  if (totals.length < 3) return <p className="muted chart__empty">İki hamleden sonra puanların gidişatı burada çizilir.</p>;

  // The player last, so their line is drawn on top.
  const seats = [...players.others].reverse().concat(players.me);
  const shownOrder = [players.me, ...players.others];
  const top = Math.max(20, ...totals.map((t) => Math.max(...t)));
  const steps = totals.length - 1;
  const x = (i: number): number => PAD.left + (i / steps) * (W - PAD.left - PAD.right);
  const y = (v: number): number => PAD.top + (1 - Math.max(0, v) / top) * (H - PAD.top - PAD.bottom);
  const line = (seat: number): string => totals.map((t, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(t[seat]).toFixed(1)}`).join("");
  const last = totals[steps];
  // End labels pushed apart so they never sit on each other.
  const labelY = spreadLabels(
    seats.map((seat) => y(last[seat])),
    LABEL_GAP,
    PAD.top - 4,
    H - PAD.bottom,
  );
  const grid = [0.5, 1].map((f) => Math.round(top * f));

  const onMove = (event: React.PointerEvent<SVGSVGElement>): void => {
    const box = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - PAD.left) / (W - PAD.left - PAD.right)) * steps);
    setAt(Math.max(0, Math.min(steps, i)));
  };
  const shown = at !== null ? totals[at] : null;

  return (
    <figure className="chart">
      <figcaption className="chart__legend">
        {shownOrder.map((seat) => (
          <span key={seat} className={`chart__key chart__key--${players.tone(seat)}`}>
            {players.name(seat)}
          </span>
        ))}
        {shown && at !== null && (
          <span className="chart__read" aria-live="polite">
            {at === 0 ? "Başlangıç" : at > game.log.length ? "Kalan harfler" : `${at}. hamle`}:{" "}
            {shownOrder.map((seat, k) => (
              <span key={seat}>
                {k > 0 && " – "}
                <strong>{shown[seat]}</strong>
              </span>
            ))}
          </span>
        )}
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="chart__svg"
        role="img"
        aria-label={`Puan gidişatı: ${shownOrder.map((seat) => `${seat === players.me ? "sen" : players.name(seat)} ${last[seat]}`).join(", ")}`}
        onPointerMove={onMove}
        onPointerLeave={() => setAt(null)}
      >
        {grid.map((v) => (
          <g key={v}>
            <line className="chart__grid" x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} />
            <text className="chart__tick" x={PAD.left} y={y(v) - 3}>
              {v}
            </text>
          </g>
        ))}
        <line className="chart__base" x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} />
        {seats.map((seat) => (
          <path key={seat} className={`chart__line chart__line--${players.tone(seat)}`} d={line(seat)} />
        ))}
        {seats.map((seat, k) => (
          <path
            key={seat}
            className={`chart__leader chart__leader--${players.tone(seat)}`}
            d={`M${(x(steps) + 3).toFixed(1)} ${y(last[seat]).toFixed(1)}L${(x(steps) + LABEL_X - 2).toFixed(1)} ${labelY[k].toFixed(1)}`}
          />
        ))}
        {seats.map((seat) => (
          <circle key={seat} className={`chart__end chart__end--${players.tone(seat)}`} cx={x(steps)} cy={y(last[seat])} r="3.5" />
        ))}
        {seats.map((seat, k) => (
          <text
            key={seat}
            className={`chart__value chart__value--${players.tone(seat)}`}
            data-seat={seat}
            x={x(steps) + LABEL_X}
            y={labelY[k] + 4}
          >
            {last[seat]}
          </text>
        ))}
        {at !== null && shown && (
          <g className="chart__cross">
            <line x1={x(at)} x2={x(at)} y1={PAD.top - 4} y2={H - PAD.bottom} />
            {seats.map((seat) => (
              <circle key={seat} className={`chart__end chart__end--${players.tone(seat)}`} cx={x(at)} cy={y(shown[seat])} r="4" />
            ))}
          </g>
        )}
        <text className="chart__tick" x={PAD.left} y={H - 3}>
          başlangıç
        </text>
        <text className="chart__tick" x={W - PAD.right} y={H - 3} textAnchor="end">
          {game.log.length}. hamle
        </text>
      </svg>
    </figure>
  );
}
