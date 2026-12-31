import { useSyncExternalStore } from 'react';
import * as v from 'valibot';
import { demoData } from './defaults.ts';
import { same } from './equal.ts';
import { loadData } from './migrate.ts';
import { PRICE_KEYS } from './prices.ts';
import { AppDataSchema, problem as describe, type AppData } from './schema.ts';

// Every project under the same github.io address shares storage, hence the prefix.
export const KEY = 'trading-projections:data';
export const DAMAGED_KEY = 'trading-projections:unreadable';
const LIMIT = 60;

export interface Step {
  data: AppData;
  label: string;
}
interface State {
  data: AppData;
  past: Step[];
  future: Step[];
  problem: string | null;
}

let state: State;
let lastKey: string | null = null;
let lastAt = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let dirty = false;
/** True while a number box is being typed in, so that all of its keystrokes undo as one step. */
let typing = false;
/** True when saved data could be neither read nor copied. Nothing is saved over it until the user chooses to. */
let locked = false;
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
  } catch {
    locked = true;
    return { ...blank, data: demoData(), problem: `Your saved data could not be read. ${error} There is no room to keep a copy, so nothing new will be saved until you download it and restore a backup or start again.` };
  }
  return { ...blank, data: demoData(), problem: `Your saved data could not be read. ${error} A copy has been kept.` };
}

/** The saved text that could not be read, if there is any. */
export function unreadable(): string | null {
  try {
    return localStorage.getItem(DAMAGED_KEY) ?? (locked ? localStorage.getItem(KEY) : null);
  } catch {
    return null;
  }
}
/** Allows saving again, after the user has chosen to replace what could not be read. */
export const unlock = () => { locked = false; };

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export function flush() {
  clearTimeout(timer);
  if (!dirty || locked) return;
  // Saving something that cannot be read back would lose everything, so keep the last good copy instead.
  const checked = v.safeParse(AppDataSchema, state.data);
  if (!checked.success) {
    set({ problem: `Your last change cannot be saved: ${describe(checked.issues)} Undo it to carry on. Nothing saved before it is lost.` });
    return;
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(state.data));
    dirty = false;
    if (state.problem?.startsWith('Your last change')) set({ problem: null });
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
    if (e.key !== KEY || !e.newValue || dirty) return;
    const next = read();
    // Keep undo when the other tab only changed how things look or fetched prices.
    set(same(keepCurrent(state.data, next.data), next.data) ? { data: next.data } : next);
  });
}

/** Undo must not uncover balances, change the theme or year, or bring back old prices. */
function keepCurrent(old: AppData, now: AppData): AppData {
  const prices = { ...old.prices };
  for (const key of PRICE_KEYS) {
    const p = now.prices[key];
    if (p.source === 'feed' && p.date >= old.prices[key].date) prices[key] = { ...p, manual: old.prices[key].manual };
  }
  const { hideBalances, theme, redScreen, focusYear } = now.settings;
  return { ...old, prices, settings: { ...old.settings, hideBalances, theme, redScreen, focusYear } };
}

/** Call when a number box gains or loses focus. */
export function setTyping(on: boolean) {
  typing = on;
  lastKey = null;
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
    const joined = merge !== undefined && merge === lastKey && (typing || now - lastAt < 1000);
    lastKey = merge ?? null;
    lastAt = now;
    const start = state.past.at(-1);
    // Back where the edit began, so there is nothing to undo.
    if (joined && start && same(start.data, data)) {
      lastKey = null;
      set({ data, past: state.past.slice(0, -1) });
    } else {
      set({ data, future: [], past: joined ? state.past : [...state.past.slice(-LIMIT + 1), { data: state.data, label }] });
    }
  } else {
    set({ data });
  }
  save();
}

export function undo(): string | null {
  const last = state.past.at(-1);
  if (!last) return null;
  lastKey = null;
  set({ data: keepCurrent(last.data, state.data), past: state.past.slice(0, -1), future: [...state.future, { data: state.data, label: last.label }] });
  save();
  return last.label;
}

export function redo(): string | null {
  const next = state.future.at(-1);
  if (!next) return null;
  lastKey = null;
  set({ data: keepCurrent(next.data, state.data), future: state.future.slice(0, -1), past: [...state.past, { data: state.data, label: next.label }] });
  save();
  return next.label;
}

/** The newest undo step, so a message can offer to undo its own change and nothing later. */
export const lastStep = (): Step | undefined => state.past.at(-1);
export const getState = (): State => state;
export const dismissProblem = () => set({ problem: null });
export const useStore = <T,>(select: (s: State) => T): T => {
  const get = () => select(state);
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, get, get);
};
