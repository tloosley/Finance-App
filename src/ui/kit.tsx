import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { lastStep, setTyping, undo, useStore, type Step } from '../data/store.ts';
import { number } from './format.ts';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

const PATHS = {
  home: 'M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4z',
  projections: 'M4 19V5M4 19h16M7.5 15.5c4-.5 7-3 11-9',
  compare: 'M4 17c5 0 8-3 16-10M4 13c6 1 10 1 16 5M4 5v14',
  scenarios: 'M6 5v14M12 5v14M18 5v14M4 9h4M10 15h4M16 8h4',
  more: 'M5 7h14M5 12h14M5 17h14',
  eye: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  eyeOff: 'M4 4l16 16M9.5 6.4A9 9 0 0 1 12 6c5.5 0 9 6 9 6a15 15 0 0 1-2.7 3.200M6.3 8A15 15 0 0 0 3 12s3.5 6 9 6c1.4 0 2.6-.4 3.7-.9',
  undo: 'M8 6 4 10l4 4M4 10h10a5 5 0 0 1 0 10h-3',
  redo: 'M16 6l4 4-4 4M20 10H10a5 5 0 0 0 0 10h3',
  chevron: 'M6 9.5 12 15.5 18 9.5',
  next: 'M9.5 6 15.5 12 9.5 18',
  back: 'M14.5 6 8.5 12 14.5 18',
  warn: 'M12 4 2.8 20h18.400zM12 10v4.500M12 17.200v.3',
  share: 'M12 15V4M8 7.5 12 4l4 3.500M6 11v9h12v-9',
  close: 'M6 6l12 12M18 6 6 18',
} as const;
export type IconName = keyof typeof PATHS;

export const Icon = ({ name, size = 24, className }: { name: IconName; size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cx('shrink-0', className)}>
    <path d={PATHS[name]} />
  </svg>
);

export function Button({ kind = 'plain', className, ...rest }: { kind?: 'main' | 'plain' | 'quiet' | 'danger' } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const styles = {
    main: 'bg-accent text-on-accent',
    plain: 'border border-control bg-surface text-ink',
    quiet: 'text-accent underline-offset-4 hover:underline',
    danger: 'border border-bad text-bad bg-surface',
  }[kind];
  return <button type="button" className={cx('inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 font-semibold disabled:opacity-50', styles, className)} {...rest} />;
}

export const IconButton = ({ name, label, ...rest }: { name: IconName; label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" aria-label={label} title={label} className="grid size-11 place-items-center rounded-lg text-ink disabled:opacity-35" {...rest}><Icon name={name} /></button>
);

export const Panel = ({ children, className, title, id }: { children: ReactNode; className?: string; title?: string; id?: string }) => (
  <section id={id} className={cx('border-y border-line bg-surface px-4 py-4 sm:rounded-xl sm:border sm:px-5', className)}>
    {title && <h2 className="mb-3 text-lg font-semibold">{title}</h2>}
    {children}
  </section>
);

export const Note = ({ children, kind = 'info' }: { children: ReactNode; kind?: 'info' | 'warn' }) =>
  kind === 'warn' ? (
    <p className="flex gap-2 rounded-lg bg-warn-bg px-3 py-2 text-sm text-warn-ink"><Icon name="warn" size={20} /><span><span className="sr-only">Warning: </span>{children}</span></p>
  ) : (
    <p className="text-sm text-muted">{children}</p>
  );

interface NumberProps {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  prefix?: string;
  suffix?: string;
  /** Shown value = stored value × scale (100 for percentages). */
  scale?: number;
  digits?: number;
  whole?: boolean;
  hint?: string;
  hideLabel?: boolean;
  compact?: boolean;
  masked?: boolean;
}

const NUMBER = /^-?(\d+\.?\d*|\.\d+)$/;
const GROUPED = /^-?\d{1,3}(,\d{3})+(\.\d*)?$/;
/** Part-way through typing something like 1,250, so not a mistake yet. */
const GROUPING = /^-?\d{1,3}(,\d{3})*,\d{0,2}$/;

/**
 * A number box that shows problems beside it and only passes on values that are valid.
 * If typing ends on something invalid, the value goes back to what it was before.
 */
export function NumberField({ label, value, onChange, min = 0, max = 1e9, prefix, suffix, scale = 1, digits = 8, whole, hint, hideLabel, compact, masked }: NumberProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const before = useRef(value);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The last value this box knows about. Anything else came from outside, such as a slider or undo.
  const [known, setKnown] = useState(value);
  if (Math.abs(value - known) > 1e-9 * Math.max(1, Math.abs(value))) {
    setKnown(value);
    setDraft(null);
    setError(null);
  }
  useEffect(() => () => setTyping(false), []);
  // Lets a form refuse to submit while this box shows a problem.
  useEffect(() => { input.current?.setCustomValidity(error ?? ''); }, [error]);

  const shown = Number((value * scale).toFixed(digits));
  const plain = shown.toLocaleString('en-GB', { maximumFractionDigits: digits, useGrouping: false });
  const text = draft ?? (masked ? '•••••' : shown >= 10_000 || shown <= -10_000 ? shown.toLocaleString('en-GB', { maximumFractionDigits: digits }) : plain);
  const unit = (x: number) => `${prefix ?? ''}${number(x, 6)}${suffix ? (suffix.length > 2 ? ` ${suffix}` : suffix) : ''}`;
  const check = (raw: string): number | string => {
    const typed = raw.replace(/[\s£$%]/g, '').replace('−', '-');
    if (typed.includes(',') && !GROUPED.test(typed)) return /^-?\d+,\d+$/.test(typed) ? 'Use a full stop for decimals, as in 12.5.' : 'Enter a number.';
    const cleaned = typed.replaceAll(',', '');
    if (!NUMBER.test(cleaned)) return 'Enter a number.';
    const n = Number(cleaned);
    if (whole && !Number.isInteger(n)) return 'Enter a whole number.';
    if (n < Number((min * scale).toFixed(10))) return masked ? 'That is too low.' : `Must be ${unit(min * scale)} or more.`;
    if (n > Number((max * scale).toFixed(10))) return masked ? 'That is too high.' : `Must be ${unit(max * scale)} or less.`;
    return Number((n / scale).toPrecision(15));
  };
  const pass = (n: number) => { setKnown(n); if (n !== value) onChange(n); };
  return (
    <div className={compact ? '' : 'w-full min-w-0'}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1 block text-sm font-medium'}>{label}</label>
      <div className={cx('flex min-h-11 items-center rounded-lg border bg-surface px-3 focus-within:outline-3 focus-within:outline-accent', error ? 'border-bad' : 'border-control', compact && 'w-28')}>
        {prefix && <span className="text-muted" aria-hidden="true">{prefix}</span>}
        <input
          ref={input}
          id={id}
          type="text"
          inputMode={min < 0 ? 'text' : whole ? 'numeric' : 'decimal'}
          autoComplete="off"
          className="min-h-11 w-full min-w-0 bg-transparent px-1 outline-none"
          value={text}
          aria-invalid={error !== null}
          aria-describedby={error ? `${id}-e` : hint ? `${id}-h` : undefined}
          onFocus={(e) => {
            before.current = value;
            setTyping(true);
            if (draft === null) setDraft(masked ? '' : plain);
            const el = e.currentTarget;
            requestAnimationFrame(() => el.select());
          }}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            const r = check(raw);
            if (typeof r === 'number') { setError(null); pass(r); } else {
              setError(GROUPING.test(raw.trim()) ? null : r);
              pass(before.current);
            }
          }}
          onBlur={() => {
            setTyping(false);
            if (draft === null) return;
            const r = check(draft);
            if (typeof r === 'number' || draft.trim() === '') { setDraft(null); setError(null); } else setError(r);
          }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.currentTarget.form) e.currentTarget.blur(); }}
        />
        {suffix && <span className="shrink-0 text-muted" aria-hidden="true">{suffix}</span>}
      </div>
      {error && <p id={`${id}-e`} role="alert" className="mt-1 text-sm text-bad">{error} Using {masked ? 'your last value' : unit(shown)} for now.</p>}
      {!error && hint && <p id={`${id}-h`} className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}

/** A slider with an exact box beside it. */
export function SliderField(p: NumberProps & { min: number; max: number; step: number; sliderMin?: number; sliderMax?: number; ends?: [string, string] }) {
  // Stretches to fit a value typed beyond its usual range, and stays stretched so that you can drag back.
  const [range, setRange] = useState({ low: Math.min(p.sliderMin ?? p.min, p.value), top: Math.max(p.sliderMax ?? p.max, p.value) });
  if (p.value < range.low || p.value > range.top) setRange({ low: Math.min(range.low, p.value), top: Math.max(range.top, p.value) });
  const start = useRef(p.value);
  const { low, top } = range;
  const fill = ((p.value - low) / (top - low)) * 100;
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-x-3">
        <span className="min-w-0 pt-2.5 font-medium" aria-hidden="true">{p.label}</span>
        <NumberField {...p} hideLabel compact />
      </div>
      {p.masked ? <p className="mt-1 text-sm text-muted">The slider is hidden with your balances.</p> : (
        <input type="range" className="range block" aria-label={`${p.label} slider`} min={low} max={top} step={p.step} value={p.value}
          aria-valuetext={`${p.prefix ?? ''}${number(p.value * (p.scale ?? 1), 2)}${p.suffix ?? ''}`}
          // A touch that turns into scrolling the page must not leave the slider moved.
          onPointerDown={() => { start.current = p.value; }} onPointerCancel={() => { if (start.current !== p.value) p.onChange(start.current); }}
          style={{ '--fill': `${fill}%` } as CSSProperties} onChange={(e) => p.onChange(Number(e.target.value))} />
      )}
      {p.ends && !p.masked && <div className="-mt-2 flex justify-between gap-3 text-sm text-muted" aria-hidden="true"><span>{p.ends[0]}</span><span className="text-right">{p.ends[1]}</span></div>}
    </div>
  );
}

/** A name that must not be empty. It can be cleared while typing, and is only saved once it has something in it. */
export function NameField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [known, setKnown] = useState(value);
  if (value !== known) { setKnown(value); if (value !== draft.trim()) setDraft(value); }
  return <TextField label={label} value={draft} onChange={(x) => { setDraft(x); if (x.trim()) onChange(x.trim()); }} hint={draft.trim() ? undefined : `Enter a name. Still called ${value}.`} />;
}

export function SelectField<T extends string>({ label, value, onChange, options, hideLabel, hint }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string; group?: string }[]; hideLabel?: boolean; hint?: string }) {
  const id = useId();
  const groups = [...new Set(options.map((o) => o.group))];
  const list = (g?: string) => options.filter((o) => o.group === g).map((o) => <option key={o.value} value={o.value}>{o.label}</option>);
  return (
    <div className="w-full min-w-0">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1 block text-sm font-medium'}>{label}</label>
      <div className="relative">
        <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)} className="min-h-11 w-full appearance-none truncate rounded-lg border border-control bg-surface py-2 pr-9 pl-3">
          {groups.map((g) => (g ? <optgroup key={g} label={g}>{list(g)}</optgroup> : list(undefined)))}
        </select>
        <Icon name="chevron" size={20} className="pointer-events-none absolute top-3 right-2.5 text-muted" />
      </div>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}

export function TextField({ label, value, onChange, type = 'text', maxLength = 60, hint, max }: { label: string; value: string; onChange: (v: string) => void; type?: 'text' | 'date' | 'month'; maxLength?: number; hint?: string; max?: string }) {
  const id = useId();
  return (
    <div className="w-full min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      <input id={id} type={type} value={value} maxLength={maxLength} max={max} onChange={(e) => onChange(e.target.value)}
        placeholder={type === 'month' ? 'YYYY-MM' : undefined}
        className="min-h-11 w-full min-w-0 appearance-none rounded-lg border border-control bg-surface px-3 py-2" />
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}

export function Toggle({ label, on, onChange, hint }: { label: string; on: boolean; onChange: (on: boolean) => void; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex min-h-11 w-full items-center justify-between gap-4 py-1.5 text-left">
      <span><span className="font-medium">{label}</span>{hint && <span className="block text-sm text-muted">{hint}</span>}</span>
      <span aria-hidden="true" className={cx('relative h-7 w-12 shrink-0 rounded-full border-2', on ? 'border-accent bg-accent' : 'border-control bg-surface')}>
        <span className={cx('absolute top-1/2 size-4.5 -translate-y-1/2 rounded-full transition-[left]', on ? 'left-6 bg-on-accent' : 'left-1 bg-control')} />
      </span>
    </button>
  );
}

export function Segmented<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-wrap rounded-lg bg-sunken p-1">
        {options.map((o) => (
          <label key={o.value} data-on={o.value === value || undefined} className={cx('segment relative flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-md px-2 text-center has-focus-visible:outline-3 has-focus-visible:outline-accent', o.value === value ? 'bg-surface font-semibold shadow-[0_0_0_1px_var(--control)]' : 'text-muted')}>
            <input type="radio" name={name} className="absolute inset-0 opacity-0" checked={o.value === value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { const d = ref.current; d?.showModal(); return () => d?.close(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()} className="rounded-t-2xl p-0 sm:rounded-2xl">
      <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id={id} className="text-xl font-semibold">{title}</h2>
          <IconButton name="close" label="Close" onClick={onClose} />
        </div>
        {children}
      </div>
    </dialog>
  );
}

export const Detail = ({ label, children, strong }: { label: ReactNode; children: ReactNode; strong?: boolean }) => (
  <div className="flex items-baseline justify-between gap-4 py-1.5">
    <dt className="text-muted">{label}</dt>
    <dd className={cx('text-right', strong && 'font-semibold')}>{children}</dd>
  </div>
);

export const LinkRow = ({ href, title, detail }: { href: string; title: string; detail?: string }) => (
  <li>
    <a href={href} className="flex min-h-14 items-center justify-between gap-3 py-2.5">
      <span className="min-w-0"><span className="font-medium">{title}</span>{detail && <span className="block text-sm text-muted">{detail}</span>}</span>
      <Icon name="next" size={20} className="text-muted" />
    </a>
  </li>
);

/* Short messages, with an undo for anything that removed something. */
type Toast = { text: string; step?: Step };
let show: (t: Toast) => void = () => {};
/** With `canUndo`, offers to undo the change just made. Call it after making the change. */
export const toast = (text: string, canUndo = false) => show({ text, step: canUndo ? lastStep() : undefined });

export function Toasts() {
  const [t, setT] = useState<Toast | null>(null);
  // Once something newer has changed, undo would hit that instead, so the message goes.
  const newest = useStore((s) => s.past.at(-1));
  const current = t && (!t.step || t.step === newest) ? t : null;
  useEffect(() => { show = setT; return () => { show = () => {}; }; }, []);
  useEffect(() => { if (!t) return; const timer = setTimeout(() => setT(null), t.step ? 8000 : 4000); return () => clearTimeout(timer); }, [t]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4">
      {current && (
        <div className="pointer-events-auto flex max-w-md items-center gap-2 rounded-lg bg-ink py-1 pr-1 pl-4 text-bg">
          <span className="min-w-0 py-2">{current.text}</span>
          {current.step ? <button type="button" className="min-h-11 px-3 font-semibold underline" onClick={() => { undo(); setT(null); }}>Undo</button> : <span className="pr-3" />}
        </div>
      )}
    </div>
  );
}

export function download(name: string, content: string | Blob, type = 'application/json') {
  const url = URL.createObjectURL(typeof content === 'string' ? new Blob([content], { type }) : content);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export { cx };
