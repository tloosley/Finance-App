import * as v from 'valibot';
import type { Scenario } from '../engine/index.ts';
import { demoData } from './defaults.ts';
import { same } from './equal.ts';
import { loadData, repair } from './migrate.ts';
import { AppDataSchema, problem, SetupSchema, type Accounts, type AppData } from './schema.ts';
import { heldShares } from './select.ts';

export interface Change {
  label: string;
  from: string;
  to: string;
  /** Shows a balance, so it is covered when balances are hidden. */
  secret?: boolean;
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
    // Demo holdings and purchases go, but plans and scenarios made while exploring are kept.
    const base = current.demo ? { ...demoData(), settings: current.settings, scenarios: current.scenarios, originals: current.originals, savedPlans: current.savedPlans } : current;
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
      // The setup's holdings include purchases up to its date. Later ones still add to them.
      purchases: base.purchases.map((p) => (p.date <= s.prices.date ? { ...p, alreadyHeld: true } : p)),
      prices: { TSLA: slot('TSLA'), SPCX: slot('SPCX'), GBPUSD: slot('GBPUSD') },
      company: s.company,
      merger: s.merger,
      scenarios: [...base.scenarios.filter((x) => !ids.has(x.id)), ...s.scenarios],
      originals: [...base.originals.filter((x) => !ids.has(x.id)), ...s.scenarios],
      plan: { ...base.plan, ...s.plan },
      settings: { ...base.settings, monthsRemaining: s.monthsRemaining },
    });
    const checked = v.safeParse(AppDataSchema, next);
    if (!checked.success) return { ok: false, error: problem(checked.issues) };
    return { ok: true, kind: 'setup', next, changes: diff(current, next) };
  }
  if (format === 'trading-projections-backup') {
    const loaded = loadData((raw as { data?: unknown }).data);
    if (!loaded.ok) return loaded;
    // Restoring must never uncover balances that are hidden now, or make the screen unreadable.
    const next = { ...loaded.data, settings: { ...loaded.data.settings, hideBalances: current.settings.hideBalances || loaded.data.settings.hideBalances, redScreen: current.settings.redScreen || loaded.data.settings.redScreen } };
    return { ok: true, kind: 'backup', next, changes: diff(current, next) };
  }
  return { ok: false, error: 'This file was not made by Trading Projections.' };
}

export function diff(a: AppData, b: AppData): Change[] {
  const changes: Change[] = [];
  const add = (label: string, from: string | number, to: string | number, secret = false) => {
    if (String(from) !== String(to)) changes.push({ label, from: String(from), to: String(to), ...(secret && { secret }) });
  };
  const list = (label: string, x: readonly unknown[], y: readonly unknown[]) => {
    if (x.length !== y.length) add(label, x.length, y.length);
    else if (!same(x, y)) changes.push({ label, from: '', to: 'Edited' });
  };
  const n = (x: number, digits = 8) => x.toLocaleString('en-GB', { maximumFractionDigits: digits });
  const name = (d: AppData, id: string) => d.scenarios.find((s) => s.id === id)?.name ?? id;
  const accounts = (h: Accounts) => `ISA ${n(h.isa, 4)}, Invest ${n(h.invest, 4)}, no account ${n(h.unassigned, 4)}`;
  for (const stock of ['TSLA', 'SPCX'] as const) {
    add(`${stock} shares`, n(heldShares(a, stock)), n(heldShares(b, stock)), true);
    add(`${stock} accounts`, accounts(a.holdings[stock]), accounts(b.holdings[stock]), true);
  }
  add('Monthly amount', `£${n(a.plan.monthlyGbp)}`, `£${n(b.plan.monthlyGbp)}`, true);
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
  const edited = b.scenarios.filter((s) => a.scenarios.some((x) => x.id === s.id && !same(x, s)));
  if (edited.length) changes.push({ label: 'Scenarios changed', from: '', to: edited.map((s) => s.name).join(', ') });
  const [p, q, s, t] = [a.plan, b.plan, a.settings, b.settings];
  const pct = (x: number) => `${n(x * 100)}%`;
  const onOff = (on: boolean, detail: string) => (on ? detail : 'Off');
  add('Yearly increase', pct(p.annualIncrease), pct(q.annualIncrease));
  const lumps = (x: typeof p) => x.lumpSums.map((l) => `£${n(l.amountGbp)} in ${l.month}`).join(', ') || 'None';
  add('Lump sums', lumps(p), lumps(q), true);
  const pause = (x: typeof p) => (x.pause ? `${x.pause.from} to ${x.pause.to}` : 'None');
  add('Contribution pause', pause(p), pause(q));
  add('Last contribution', p.stopAfter ?? 'No end', q.stopAfter ?? 'No end');
  add('Merger date', p.mergerYear ? `End of ${p.mergerYear}` : 'Today', q.mergerYear ? `End of ${q.mergerYear}` : 'Today');
  const catchUp = (x: typeof p) => (x.catchUp.kind === 'default' ? 'End of next year' : x.catchUp.kind === 'year' ? `End of ${x.catchUp.year}` : `Never, ${pct(x.catchUp.growth)} a year instead`);
  add('Reaches fair value', catchUp(p), catchUp(q));
  add('View', p.view === 'merged' ? 'If merged' : 'Two stocks', q.view === 'merged' ? 'If merged' : 'Two stocks');
  add('Mode', s.mode, t.mode);
  add('Months left in 2026', s.monthsRemaining, t.monthsRemaining);
  add('Project up to', s.horizon, t.horizon);
  add("Today's money", onOff(s.inflation.on, `${pct(s.inflation.rate)} inflation`), onOff(t.inflation.on, `${pct(t.inflation.rate)} inflation`));
  add('Future exchange rate', onOff(s.futureFx.on, `${n(s.futureFx.rate)} by ${s.futureFx.byYear}`), onOff(t.futureFx.on, `${n(t.futureFx.rate)} by ${t.futureFx.byYear}`));
  add('Diversified line', onOff(s.diversified.on, pct(s.diversified.rate)), onOff(t.diversified.on, pct(t.diversified.rate)));
  add('Tax estimate', onOff(s.tax.on, 'On'), onOff(t.tax.on, 'On'));
  list('Saved plans', a.savedPlans, b.savedPlans);
  list('Logged purchases', a.purchases, b.purchases);
  list('Snapshots', a.snapshots, b.snapshots);
  // Anything not named above, so the preview never claims that nothing changes when something does.
  const named = new Set(changes.map((c) => c.label));
  // Each part, with the line above that already covers it.
  const rest = (d: AppData): [string, unknown][] => [
    ['', { ...d.company, spacexSharesBn: 0, teslaSharesBn: 0 }],
    ['', [d.settings.blend, d.settings.theme, d.settings.redScreen]],
    ['Merger terms', [d.merger.fixedName, d.merger.fixedShare, d.plan.customShare]],
    ["Today's money", d.settings.inflation],
    ['Future exchange rate', d.settings.futureFx],
    ['Diversified line', d.settings.diversified],
    ['Tax estimate', d.settings.tax],
  ];
  const now = rest(b);
  if (rest(a).some(([line, x], i) => !named.has(line) && !same(x, now[i]![1]))) changes.push({ label: 'Other settings', from: '', to: 'Edited' });
  return changes;
}

export const makeBackup = (data: AppData, today: string): string => JSON.stringify({ format: 'trading-projections-backup', savedOn: today, data }, null, 2);
