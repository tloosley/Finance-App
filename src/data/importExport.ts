import * as v from 'valibot';
import type { Scenario } from '../engine/index.ts';
import { demoData } from './defaults.ts';
import { loadData, repair } from './migrate.ts';
import { problem, SetupSchema, type Accounts, type AppData } from './schema.ts';
import { heldShares } from './select.ts';

export interface Change {
  label: string;
  from: string;
  to: string;
}
export type ImportResult = { ok: true; kind: 'setup' | 'backup'; next: AppData; changes: Change[] } | { ok: false; error: string };

export function readImport(text: string, current: AppData): ImportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, '').trim());
  } catch {
    return { ok: false, error: 'This is not a valid setup or backup. Check that you copied the whole file, from the first { to the last }.' };
  }
  const format = typeof raw === 'object' && raw !== null && 'format' in raw ? raw.format : null;
  if (format === 'trading-projections-setup') {
    const parsed = v.safeParse(SetupSchema, raw);
    if (!parsed.success) return { ok: false, error: problem(parsed.issues) };
    const s = parsed.output;
    const base = current.demo ? { ...demoData(), settings: current.settings } : current;
    const ids = new Set(s.scenarios.map((x) => x.id));
    const slot = (key: 'TSLA' | 'SPCX' | 'GBPUSD') => {
      const now = current.prices[key];
      // Keep a price that was fetched after the setup was made.
      return now.source === 'feed' && now.date > s.prices.date ? now : { value: s.prices[key], date: s.prices.date, source: 'import' as const, manual: null };
    };
    const next = repair({
      ...base,
      ready: true,
      demo: false,
      holdings: s.holdings,
      purchases: base.purchases.map((p) => ({ ...p, alreadyHeld: true })),
      prices: { TSLA: slot('TSLA'), SPCX: slot('SPCX'), GBPUSD: slot('GBPUSD') },
      company: s.company,
      merger: s.merger,
      scenarios: [...base.scenarios.filter((x) => !ids.has(x.id)), ...s.scenarios],
      originals: [...base.originals.filter((x) => !ids.has(x.id)), ...s.scenarios],
      plan: { ...base.plan, ...s.plan },
      settings: { ...base.settings, monthsRemaining: s.monthsRemaining },
    });
    return { ok: true, kind: 'setup', next, changes: diff(current, next) };
  }
  if (format === 'trading-projections-backup') {
    const loaded = loadData((raw as { data?: unknown }).data);
    if (!loaded.ok) return loaded;
    return { ok: true, kind: 'backup', next: loaded.data, changes: diff(current, loaded.data) };
  }
  return { ok: false, error: 'This file was not made by Trading Projections.' };
}

export function diff(a: AppData, b: AppData): Change[] {
  const changes: Change[] = [];
  const add = (label: string, from: string | number, to: string | number) => {
    if (String(from) !== String(to)) changes.push({ label, from: String(from), to: String(to) });
  };
  const n = (x: number, digits = 8) => x.toLocaleString('en-GB', { maximumFractionDigits: digits });
  const name = (d: AppData, id: string) => d.scenarios.find((s) => s.id === id)?.name ?? id;
  const accounts = (h: Accounts) => `ISA ${n(h.isa, 4)}, Invest ${n(h.invest, 4)}, no account ${n(h.unassigned, 4)}`;
  for (const stock of ['TSLA', 'SPCX'] as const) {
    add(`${stock} shares`, n(heldShares(a, stock)), n(heldShares(b, stock)));
    add(`${stock} accounts`, accounts(a.holdings[stock]), accounts(b.holdings[stock]));
  }
  add('Monthly amount', `£${n(a.plan.monthlyGbp)}`, `£${n(b.plan.monthlyGbp)}`);
  add('Split to SpaceX', `${n(a.plan.splitSpacex * 100)}%`, `${n(b.plan.splitSpacex * 100)}%`);
  add('TSLA scenario', name(a, a.plan.scenarioTSLA), name(b, b.plan.scenarioTSLA));
  add('SPCX scenario', name(a, a.plan.scenarioSPCX), name(b, b.plan.scenarioSPCX));
  const terms = (d: AppData) => (d.plan.terms === 'market' ? 'Market price ratio' : d.plan.terms === 'fixed' ? d.merger.fixedName : `Custom, ${n(d.plan.customShare * 100)}% to SpaceX`);
  add('Merger terms', terms(a), terms(b));
  for (const key of ['TSLA', 'SPCX', 'GBPUSD'] as const) add(`${key} price`, n((a.prices[key].manual ?? a.prices[key]).value), n((b.prices[key].manual ?? b.prices[key]).value));
  add('SpaceX company shares', `${n(a.company.spacexSharesBn)}bn`, `${n(b.company.spacexSharesBn)}bn`);
  add('Tesla company shares', `${n(a.company.teslaSharesBn)}bn`, `${n(b.company.teslaSharesBn)}bn`);
  add('Merged company shares', `${n(a.merger.mergedSharesBn)}bn`, `${n(b.merger.mergedSharesBn)}bn`);
  const names = (s: Scenario[]) => new Set(s.map((x) => x.name));
  const [before, after] = [names(a.scenarios), names(b.scenarios)];
  const added = [...after].filter((x) => !before.has(x));
  const removed = [...before].filter((x) => !after.has(x));
  if (added.length) changes.push({ label: 'Scenarios added', from: '', to: added.join(', ') });
  if (removed.length) changes.push({ label: 'Scenarios removed', from: removed.join(', '), to: '' });
  const edited = b.scenarios.filter((s) => a.scenarios.some((x) => x.id === s.id && JSON.stringify(x) !== JSON.stringify(s)));
  if (edited.length) changes.push({ label: 'Scenarios changed', from: '', to: edited.map((s) => s.name).join(', ') });
  add('Saved plans', a.savedPlans.length, b.savedPlans.length);
  add('Logged purchases', a.purchases.length, b.purchases.length);
  add('Snapshots', a.snapshots.length, b.snapshots.length);
  add('Mode', a.settings.mode, b.settings.mode);
  return changes;
}

export const makeBackup = (data: AppData, today: string): string => JSON.stringify({ format: 'trading-projections-backup', savedOn: today, data }, null, 2);
