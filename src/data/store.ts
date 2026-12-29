import { useSyncExternalStore } from 'react';
import { demoData } from './defaults.ts';
import { loadData } from './migrate.ts';
import type { AppData } from './schema.ts';

// Every project under the same github.io address shares storage, hence the prefix.
export const KEY = 'trading-projections:data';
export const DAMAGED_KEY = 'trading-projections:unreadable';
const LIMIT = 60;

interface State {
  data: AppData;
  past: { data: AppData; label: string }[];
  future: { data: AppData; label: string }[];
  problem: string | null;
}

let state: State;
let lastKey: string | null = null;
let lastAt = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let dirty = false;
const listeners = new Set<() => void>();

function read(): State {
  const blank = { past: [], future: [] };
  let raw: string | null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return { ...blank, data: demoData(), problem: 'This browser is blocking storage, so changes will be lost when you close the app.' };
  }
  if (!raw) return { ...blank, data: demoData(), problem: null };
  let error: string;
  try {
    const loaded = loadData(JSON.parse(raw));
    if (loaded.ok) return { ...blank, data: loaded.data, problem: null };
    error = loaded.error;
  } catch {
    error = 'The saved data is damaged.';
  }
  // Never overwrite something unreadable: keep a copy that can be exported.
  try {
    localStorage.setItem(DAMAGED_KEY, raw);
  } catch { /* storage full: the original is still under KEY until the next save */ }
  return { ...blank, data: demoData(), problem: `${error} A copy has been kept: you can download it from More, Backup.` };
}

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export function flush() {
  clearTimeout(timer);
  if (!dirty) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(state.data));
    dirty = false;
  } catch {
    set({ problem: 'Your changes could not be saved on this device. Download a backup from More, Backup.' });
  }
}

function save() {
  dirty = true;
  clearTimeout(timer);
  timer = setTimeout(flush, 250);
}

state = read();

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
  // Another tab saved: take its version instead of overwriting it later.
  window.addEventListener('storage', (e) => {
    if (e.key === KEY && e.newValue && !dirty) set(read());
  });
}

/**
 * Changes the data. `label` makes the change undoable; edits that share a
 * `merge` key within a second (such as dragging a slider) undo as one step.
 */
export function update(change: (d: AppData) => AppData, label?: string, merge?: string) {
  const data = change(state.data);
  if (data === state.data) return;
  if (label) {
    const now = Date.now();
    const joined = merge !== undefined && merge === lastKey && now - lastAt < 1000;
    lastKey = merge ?? null;
    lastAt = now;
    set({ data, future: [], past: joined ? state.past : [...state.past.slice(-LIMIT + 1), { data: state.data, label }] });
  } else {
    set({ data });
  }
  save();
}

export function undo(): string | null {
  const last = state.past.at(-1);
  if (!last) return null;
  lastKey = null;
  set({ data: last.data, past: state.past.slice(0, -1), future: [...state.future, { data: state.data, label: last.label }] });
  save();
  return last.label;
}

export function redo(): string | null {
  const next = state.future.at(-1);
  if (!next) return null;
  lastKey = null;
  set({ data: next.data, future: state.future.slice(0, -1), past: [...state.past, { data: state.data, label: next.label }] });
  save();
  return next.label;
}

export const getState = (): State => state;
export const dismissProblem = () => set({ problem: null });
export const useStore = <T,>(select: (s: State) => T): T => {
  const get = () => select(state);
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, get, get);
};
export const reload = () => set(read());
