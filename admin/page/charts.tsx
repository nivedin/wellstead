import { useState, type ReactNode } from 'react';

import { grouped, short, tick } from './format';

export type Bar = { value: number; when: string };
export type Tick = { at: number; text: string };

export function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="tile">
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}</span>
      {note && <span className="tile-note">{note}</span>}
    </div>
  );
}

/** How much of a plan's allowance is used. Null while the numbers aren't there. */
export function Meter({ label, used, included, text }: { label: string; used: number | null; included: number; text: (n: number) => string }) {
  return (
    <div className="meter">
      <div className="meter-head">
        <span className="meter-label">{label}</span>
        <span className="meter-value">{used === null ? '—' : `${text(used)} of ${text(included)}`}</span>
      </div>
      <div className="track">
        {used !== null && used > 0 && <div className="fill" style={{ width: `${Math.min(100, (used / included) * 100)}%` }} />}
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: [T, string][];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** A top that clears the tallest bar by a tenth, in three even steps of whole numbers. */
export function scale(peak: number): { step: number; max: number } {
  const raw = (Math.max(peak, 1) / 3) * 1.1;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const steps = unit >= 10 ? [1, 2, 2.5, 4, 5, 10] : [1, 2, 4, 5, 10];
  const step = Math.max(1, (steps.find((m) => m * unit >= raw) ?? 10) * unit);
  return { step, max: step * 3 };
}

export function BarChart({ bars, ticks, label, unit = 'rows', height = 220 }: {
  bars: Bar[];
  ticks: Tick[];
  label: string;
  unit?: string;
  height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const peak = Math.max(0, ...bars.map((bar) => bar.value));
  const tallest = peak > 0 ? bars.findIndex((bar) => bar.value === peak) : -1;
  const { step, max } = scale(peak);
  const n = bars.length;
  const tip = hover === null ? undefined : bars[hover];
  return (
    <div className="chart" style={{ gridTemplateRows: `${height}px 24px` }}>
      <div className="y-axis" aria-hidden="true">
        {[3, 2, 1, 0].map((k) => (
          <span key={k} style={{ top: `${((3 - k) / 3) * 100}%` }}>
            {tick(step * k)}
          </span>
        ))}
      </div>
      <div className="plot" role="img" aria-label={label} onPointerLeave={() => setHover(null)}>
        {[0, 1, 2].map((k) => (
          <div key={k} className="grid-line" style={{ top: `${(k / 3) * 100}%` }} />
        ))}
        <div className="grid-line base" />
        <div className="bars">
          {bars.map((bar, i) => (
            <div key={i} className={i === hover ? 'bar-column on' : 'bar-column'} onPointerEnter={() => setHover(i)}>
              {i === tallest && <span className="peak">{short(bar.value)}</span>}
              <div className="bar" style={{ height: `${(bar.value / max) * 100}%`, minHeight: bar.value > 0 ? 2 : 0 }} />
            </div>
          ))}
        </div>
        {tip && hover !== null && (
          <div
            className="bar-tip"
            style={{
              left: `${((hover + 0.5) / n) * 100}%`,
              transform: hover >= n / 2 ? 'translateX(calc(-100% - 14px))' : 'translateX(14px)',
            }}
          >
            <b>
              {grouped(tip.value)} {unit}
            </b>
            <span>{tip.when}</span>
          </div>
        )}
      </div>
      <div />
      <div className="x-axis" aria-hidden="true">
        {ticks.map((t) => (
          <span
            key={t.at}
            style={
              t.at === 0
                ? { left: 0 }
                : t.at === n - 1
                  ? { right: 0 }
                  : { left: `${((t.at + 0.5) / n) * 100}%`, transform: 'translateX(-50%)' }
            }
          >
            {t.text}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Horizontal bars, longest first, each against the longest. */
export function Ranked({ items }: { items: { key: string; label: ReactNode; value: number }[] }) {
  const most = Math.max(1, ...items.map((item) => item.value));
  return (
    <ol className="ranked">
      {items.map((item) => (
        <li key={item.key}>
          {item.label}
          <div className="ranked-bar">
            <div style={{ width: `${(item.value / most) * 70}%` }} />
            <span>{short(item.value)}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}
