import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { firstYear, project, toTodaysMoney, type Projection, type ProjectionInputs } from '../engine/index.ts';
import type { AppData, Plan } from '../data/schema.ts';
import { timelineOf, toInputs } from '../data/select.ts';
import { update, useStore } from '../data/store.ts';
import { isoToday, money, short } from './format.ts';

export const useData = (): AppData => useStore((s) => s.data);

/** Today's date, kept right across midnight and when the app is reopened. */
export function useToday(): string {
  const [today, setToday] = useState(isoToday);
  useEffect(() => {
    const check = () => setToday(isoToday());
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, []);
  return today;
}

export interface Run {
  input: ProjectionInputs;
  /** Exact result in the money of each year. */
  nominal: Projection;
  /** What the screens show: the same, or in today's money when that is on. */
  shown: Projection;
}

export function runPlan(d: AppData, today: string, plan: Plan = d.plan): Run {
  const input = toInputs(d, today, plan);
  const nominal = project(input);
  return { input, nominal, shown: d.settings.inflation.on ? toTodaysMoney(nominal, d.settings.inflation.rate) : nominal };
}

export function useRun(plan?: Plan): Run {
  const d = useData();
  const today = useToday();
  return useMemo(() => runPlan(d, today, plan ?? d.plan), [d, today, plan]);
}

/** The chosen year, kept inside the projected range. */
export function useFocusYear(): [number, (y: number) => void, number, number] {
  const d = useData();
  const first = firstYear(timelineOf(d, useToday()));
  const last = Math.max(first, d.settings.horizon);
  return [Math.min(last, Math.max(first, d.settings.focusYear)), setFocusYear, first, last];
}
export const setFocusYear = (focusYear: number) => update((d) => (d.settings.focusYear === focusYear ? d : { ...d, settings: { ...d.settings, focusYear } }));

export const setPlan = (change: Partial<Plan>, label: string, merge?: string) => update((d) => ({ ...d, plan: { ...d.plan, ...change } }), label, merge);
export const setSettings = (change: Partial<AppData['settings']>, label?: string, merge?: string) => update((d) => ({ ...d, settings: { ...d.settings, ...change } }), label, merge);

/** Money formatters that respect the hide-balances button. */
export function useMoney() {
  const hidden = useStore((s) => s.data.settings.hideBalances);
  return useMemo(() => {
    const mask = (symbol: string) => `${symbol}•••••`;
    return {
      hidden,
      full: (n: number, symbol = '£') => (hidden ? mask(symbol) : money(n, symbol)),
      short: (n: number, symbol = '£') => (hidden ? mask(symbol) : short(n, symbol)),
      gain: (n: number) => (hidden ? mask('£') : (Math.round(n) > 0 ? '+' : '') + money(n)),
      qty: (text: string) => (hidden ? '•••••' : text),
    };
  }, [hidden]);
}

const onHash = (l: () => void) => { window.addEventListener('hashchange', l); return () => window.removeEventListener('hashchange', l); };
const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
export function useRoute(): string[] {
  const hash = useSyncExternalStore(onHash, () => window.location.hash);
  return useMemo(() => hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decode), [hash]);
}
export const go = (path: string) => { window.location.hash = `#/${path}`; };

export function useDark(): boolean {
  const theme = useStore((s) => s.data.settings.theme);
  const query = '(prefers-color-scheme: dark)';
  const system = useSyncExternalStore(
    (l) => { const m = window.matchMedia(query); m.addEventListener('change', l); return () => m.removeEventListener('change', l); },
    () => window.matchMedia(query).matches,
  );
  return theme === 'dark' || (theme === 'system' && system);
}

/** "Name", or "Name 2" and so on when that is taken. */
export function uniqueName(name: string, taken: string[]): string {
  if (!taken.includes(name)) return name;
  for (let n = 2; ; n++) { const next = `${name.slice(0, 56)} ${n}`; if (!taken.includes(next)) return next; }
}

export const newId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
