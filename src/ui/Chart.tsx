import { scaleLinear } from 'd3-scale';
import { area, line } from 'd3-shape';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { short } from './format.ts';
import { useData, useToday } from './hooks.ts';
import { cx, Icon } from './kit.tsx';

export interface Series {
  id: string;
  name: string;
  color: string;
  values: (number | null)[];
  dash?: string;
  /** Line thickness. */
  weight?: number;
  fill?: boolean;
  /** Draw as separate points, for actual snapshots. */
  points?: { month: number; value: number }[];
}

interface Props {
  /** Months from today for each value. */
  months: number[];
  /** Year for each value; null is today. */
  years: (number | null)[];
  series: Series[];
  focus: number;
  onFocus: (year: number) => void;
  /** Whether the first point is chosen instead of `focus`. Kept inside the chart when left out. */
  atStart?: boolean;
  onStart?: (on: boolean) => void;
  /** The date and name of the first point. Defaults to today. */
  start?: { date: string; name: string };
  /** Full figures for the read-out. */
  full: (n: number) => string;
  /** Axis labels. */
  axis?: (n: number) => string;
  hidden?: boolean;
  summary: string;
  height?: number;
  max?: number;
  extra?: ReactNode;
  readout?: boolean;
}

/** Tells lines apart without colour, one pattern for each colour slot. */
const PATTERNS = [undefined, '12 6', '1 6', '14 5 1 5', '5 6', '14 5 1 5 1 5'];
export const pattern = (slot: number) => PATTERNS[slot];

export const Swatch = ({ color, dash, weight = 3, wide }: { color: string; dash?: string; weight?: number; wide?: boolean }) => (
  <svg width={wide ? 44 : 18} height="10" aria-hidden="true" className="shrink-0"><line x1={wide ? 3 : 0} x2={wide ? 41 : 18} y1="5" y2="5" stroke={color} strokeWidth={weight} strokeDasharray={dash} strokeLinecap={wide ? 'round' : undefined} /></svg>
);

const PAD = { top: 18, right: 16, bottom: 4, left: 6 };

/** Line chart with a slide-rule year scale. Drag either one; the rule is also a keyboard slider. */
export function LineChart({ months, years, series, focus, onFocus, full, axis = short, hidden, summary, height = 220, max, extra, readout = true, atStart, onStart, start }: Props) {
  const today = useToday();
  const red = useData().settings.redScreen;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(343);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(([e]) => e && setWidth(Math.round(e.contentRect.width)));
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const early = Math.min(0, ...series.flatMap((s) => (s.points ?? []).map((p) => p.month)));
  const x = scaleLinear().domain([early, months.at(-1) ?? 1]).range([PAD.left, width - PAD.right]);
  const top = max ?? Math.max(1, ...series.flatMap((s) => [...s.values.map((v) => v ?? 0), ...(s.points ?? []).map((p) => p.value)]));
  const y = scaleLinear().domain([0, top]).range([height - PAD.bottom, PAD.top]);
  if (!max) y.nice(4);
  // Holds the year it was chosen from, so choosing another year anywhere on the page clears it.
  const [startFrom, setStartFrom] = useState<number | null>(null);
  const started = atStart ?? startFrom === focus;
  const setStarted = onStart ?? ((on: boolean) => setStartFrom(on ? focus : null));
  const startName = start?.name ?? 'Today';
  const startYear = Number((start?.date ?? today).slice(0, 4));
  // Early in a year, the first point and the first year-end share a number.
  const startLabel = startYear === years[1] ? (start ? 'Start' : 'Now') : String(startYear);
  const at = started ? 0 : Math.max(1, years.indexOf(focus));
  const fx = x(months[at] ?? 0);
  const shapes = (s: Series) => s.values.map((v, i) => ({ v, m: months[i]! })).filter((p): p is { v: number; m: number } => p.v !== null);

  const nearest = (m: number) => months.reduce((best, v, i) => (Math.abs(v - m) < Math.abs(months[best]! - m) ? i : best), 0);
  const choose = (i: number) => {
    if (i === at || i < 0 || i >= months.length) return;
    const year = years[i];
    if (year == null) return setStarted(true);
    if (started) setStarted(false);
    if (year !== focus) onFocus(year);
  };
  const pick = (clientX: number) => choose(nearest(x.invert(clientX - box.current!.getBoundingClientRect().left)));
  const dragging = useRef(false);
  // Where a touch began, so that scrolling the page over the chart leaves the year alone.
  const touch = useRef<{ x: number; y: number; at: number; moved: boolean } | null>(null);
  const slide = (m: number) => {
    const i = nearest(m);
    // An arrow key moves less than a year, so step to the next point in that direction.
    choose(i === at && !dragging.current ? at + Math.sign(m - months[at]!) : i);
  };

  const last = years.at(-1) ?? focus;
  const from = x(months[1] ?? 0);
  const startX = x(months[0] ?? 0);
  const pillX = Math.min(Math.max(fx, 27), width - 27);
  const to = x(months.at(-1) ?? 1);
  const gap = years.length > 2 ? (to - from) / (years.length - 2) : 40;
  const every = gap >= 38 ? 1 : gap >= 19 ? 2 : gap >= 11 ? 4 : 5;
  const THUMB = 44;

  return (
    <figure className="m-0">
      {readout && series.length > 0 && <p className="mb-1 text-sm font-medium">{started ? startName : `End of ${focus}`}</p>}
      {readout && series.length > 0 && (
        <ul className="mb-2 grid grid-cols-1 gap-x-5 gap-y-1 sm:grid-cols-2">
          {series.map((s) => {
            const v = s.values[at];
            return (
              <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="flex min-w-0 items-center gap-2">
                  {s.points && s.values.every((q) => q === null)
                    ? <svg width="18" height="10" aria-hidden="true" className="shrink-0"><circle cx="9" cy="5" r="4" fill={s.color} /></svg>
                    : <Swatch color={s.color} dash={s.dash} weight={Math.max(3, s.weight ?? 0)} wide={red} />}
                  <span className="truncate text-sm text-muted">{s.name}</span>
                </span>
                <span className="font-semibold">{v == null ? '–' : full(v)}</span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="sr-only">{summary}</p>
      <div ref={box} className="relative select-none">
        <svg width={width} height={height} aria-hidden="true" className="block touch-pan-y"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            if (e.pointerType === 'mouse') pick(e.clientX);
            else touch.current = { x: e.clientX, y: e.clientY, at, moved: false };
          }}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse') { if (e.buttons === 1) pick(e.clientX); return; }
            const t = touch.current;
            if (!t) return;
            const [dx, dy] = [Math.abs(e.clientX - t.x), Math.abs(e.clientY - t.y)];
            if (!t.moved && dx > 8 && dx > dy) t.moved = true;
            if (t.moved) pick(e.clientX);
          }}
          onPointerUp={(e) => { if (touch.current && Math.abs(e.clientY - touch.current.y) < 12) pick(e.clientX); touch.current = null; }}
          onPointerCancel={() => { touch.current = null; }}>
          <rect width={width} height={height} fill="transparent" />
          {y.ticks(4).map((t) => (
            <line key={t} x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--line)" />
          ))}
          <line x1={fx} x2={fx} y1={PAD.top - 12} y2={height} stroke="var(--ink)" strokeWidth="1" />
          {series.map((s) => {
            const pts = shapes(s);
            return (
              <g key={s.id}>
                {s.fill && <path d={area<{ v: number; m: number }>().x((p) => x(p.m)).y0(y(0)).y1((p) => y(p.v))(pts) ?? ''} fill={s.color} opacity="0.1" />}
                <path d={line<{ v: number; m: number }>().x((p) => x(p.m)).y((p) => y(p.v))(pts) ?? ''} fill="none" stroke={s.color} strokeWidth={s.weight ?? (red ? 3 : 2.25)} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dash} />
                {s.points?.map((p) => <circle key={`${p.month}-${p.value}`} cx={x(p.month)} cy={y(p.value)} r="4.5" fill={s.color} stroke="var(--surface)" strokeWidth="2" />)}
              </g>
            );
          })}
          {series.map((s) => { const v = s.values[at]; return v == null ? null : <circle key={s.id} cx={fx} cy={y(v)} r="5" fill={s.color} stroke="var(--surface)" strokeWidth="2" />; })}
          {!hidden && y.ticks(4).filter((t) => t > 0).map((t) => <text key={t} x={PAD.left} y={y(t) - 4} fontSize="12" fill="var(--muted)" stroke="var(--surface)" strokeWidth="4" paintOrder="stroke">{axis(t)}</text>)}
        </svg>
        <div className="relative h-[52px]">
          <svg width={width} height={52} aria-hidden="true" className="absolute inset-0">
            <line x1={PAD.left} x2={width - PAD.right} y1="0.5" y2="0.5" stroke="var(--control)" />
            {years.map((yr, i) => {
              if (yr === null) return null;
              const px = x(months[i]!);
              const major = (yr - last) % every === 0;
              const near = Math.abs(px - pillX) < 42 || px - startX < 30;
              return (
                <g key={yr}>
                  <line x1={px} x2={px} y1="0" y2={major ? 11 : 6} stroke="var(--control)" />
                  {major && !near && <text x={Math.min(px, width - 15)} y="27" textAnchor="middle" fontSize="12" fill="var(--muted)">{every > 1 || gap < 44 ? `’${String(yr).slice(2)}` : yr}</text>}
                </g>
              );
            })}
            <line x1={startX} x2={startX} y1="0" y2="11" stroke="var(--control)" />
            {fx - startX >= 48 && <text x={Math.max(startX, PAD.left) - 4} y="27" fontSize="12" fill="var(--muted)">{every > 1 && /^\d/.test(startLabel) ? `’${startLabel.slice(2)}` : startLabel}</text>}
            <path d={`M${fx} 1 l6 8 h-12 z`} fill="var(--accent)" />
            <g transform={`translate(${pillX} 0)`}>
              <rect x="-27" y="9" width="54" height="28" rx="6" fill="var(--accent)" />
              <text y="28.5" textAnchor="middle" fontSize="15" fontWeight="650" fill="var(--on-accent)">{started ? startLabel : focus}</text>
            </g>
          </svg>
          <input type="range" className="ruler" aria-label="Year" min={months[0]} max={months.at(-1)} step="any" value={months[at]} onChange={(e) => slide(Number(e.target.value))}
            onPointerDown={(e) => { dragging.current = true; touch.current = { x: e.clientX, y: e.clientY, at, moved: false }; }} onPointerCancel={() => { dragging.current = false; if (touch.current) choose(touch.current.at); touch.current = null; }} onPointerUp={(e) => { dragging.current = false; touch.current = null; pick(e.clientX); }}
            aria-valuetext={`${started ? startName : `End of ${focus}`}: ${series.map((s) => { const v = s.values[at]; return `${s.name} ${v == null ? 'no value' : full(v)}`; }).join(', ')}`}
            style={{ left: startX - THUMB / 2, width: Math.max(THUMB, to - startX + THUMB) }} />
        </div>
      </div>
      {extra}
      <details className="group mt-1">
        <summary className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-accent">View as table <Icon name="chevron" size={18} className="chevron" /></summary>
        <DataTable head={['Year', ...series.filter((s) => s.values.some((v) => v !== null)).map((s) => s.name)]}
          rows={years.map((yr, i) => [yr === null ? startName : String(yr), ...series.filter((s) => s.values.some((v) => v !== null)).map((s) => (s.values[i] == null ? '–' : full(s.values[i]!)))])} caption={summary} />
      </details>
    </figure>
  );
}

export function DataTable({ head, rows, caption, marked }: { head: string[]; rows: string[][]; caption: string; marked?: number }) {
  return (
    <div className="-mx-4 overflow-x-auto sm:mx-0" tabIndex={0} role="region" aria-label={`Table. ${caption}`}>
      <table className="w-full border-separate border-spacing-0 text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead><tr>{head.map((h, i) => <th key={h + i} scope="col" className={cx('border-b border-control bg-surface px-3 py-2 align-bottom font-semibold', i === 0 ? 'sticky left-0 z-10 pl-4 text-left' : 'text-right')}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, n) => (
            <tr key={n}>
              {r.map((c, i) => i === 0
                ? <th key={i} scope="row" className={cx('sticky left-0 z-10 border-b border-line py-2 pr-3 pl-4 text-left font-semibold whitespace-nowrap', n === marked ? 'bg-accent-soft' : 'bg-surface')}>{c}</th>
                : <td key={i} className={cx('border-b border-line px-3 py-2 text-right whitespace-nowrap', n === marked && 'bg-accent-soft')}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
