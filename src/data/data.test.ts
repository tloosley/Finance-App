import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { project } from '../engine/index.ts';
import { demoData } from './defaults.ts';
import { makeBackup, readImport } from './importExport.ts';
import { loadData } from './migrate.ts';
import { applyQuotes, daysBetween } from './prices.ts';
import type { AppData, Setup } from './schema.ts';
import { costBasis, heldShares, toInputs } from './select.ts';

const today = '2026-12-29';
const setup: Setup = {
  format: 'trading-projections-setup', version: 1,
  holdings: { TSLA: { isa: 8, invest: 3, unassigned: 0 }, SPCX: { isa: 0, invest: 0, unassigned: 9 } },
  prices: { TSLA: 300, SPCX: 120, GBPUSD: 1.2, date: '2026-10-20' },
  company: { spacexSharesBn: 12, teslaSharesBn: 3, sharesPerTrancheBn: 0.03, asOf: '2026-10-20', baseYear: 2026 },
  merger: { mergedSharesBn: 6, fixedShare: 0.45, fixedName: 'Test deal' },
  plan: { monthlyGbp: 250, splitSpacex: 0.3, scenarioTSLA: 'x', scenarioSPCX: 'claude-bear', terms: 'fixed' },
  monthsRemaining: 2,
  scenarios: [{ kind: 'fairValue', id: 'x', name: 'Example', origin: 'imported', anchorYears: [2026, 2036], spacexBn: [1000, 2000], teslaBn: [900, 1800] }],
};
const importOk = (x: unknown, d: AppData = demoData()) => { const r = readImport(JSON.stringify(x), d); if (!r.ok) throw new Error(r.error); return r; };

describe('import', () => {
  it('applies a setup and lists what changes', () => {
    const r = importOk(setup);
    expect(heldShares(r.next, 'TSLA')).toBe(11);
    expect(r.next.plan.scenarioTSLA).toBe('x');
    expect(r.next.demo).toBe(false);
    expect(r.changes.map((c) => c.label)).toEqual(expect.arrayContaining(['TSLA shares', 'Monthly amount', 'Scenarios added', 'Merger terms']));
    expect(importOk(setup, r.next).changes).toEqual([]);
  });
  it.each([
    ['not json', '{'],
    ['another app', '{"format":"other"}'],
    ['negative shares', JSON.stringify({ ...setup, holdings: { ...setup.holdings, TSLA: { isa: -1, invest: 0, unassigned: 0 } } })],
    ['text price', JSON.stringify({ ...setup, prices: { ...setup.prices, TSLA: '300' } })],
    ['negative selectable value', JSON.stringify({ ...setup, scenarios: [{ ...setup.scenarios[0], spacexBn: [-5, 2] }] })],
  ])('rejects %s with a reason', (_, text) => {
    const r = readImport(text, demoData());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeGreaterThan(10);
  });
  it('allows a negative value only for reference', () => {
    const r = importOk({ ...setup, scenarios: [{ ...setup.scenarios[0], id: 'neg', spacexBn: [-5, 2], referenceOnly: true }], plan: { ...setup.plan, scenarioTSLA: 'neg' } });
    expect(r.next.plan.scenarioTSLA).toBe('claude-bear');
  });
  it('round-trips a backup', () => {
    const d = importOk(setup).next;
    const r = readImport(makeBackup(d, today), demoData());
    expect(r.ok && r.next).toEqual(d);
  });
});

describe('import details', () => {
  const buy = (date: string) => ({ id: date, date, stock: 'TSLA' as const, shares: 1, priceUsd: 300, fx: 1.2, account: 'isa' as const, alreadyHeld: false });
  it('keeps adding purchases made after the setup was written', () => {
    const d = { ...importOk(setup).next, purchases: [buy('2026-10-01'), buy('2026-12-01')] };
    const r = importOk(setup, d);
    expect(r.next.purchases.map((p) => p.alreadyHeld)).toEqual([true, false]);
    expect(heldShares(r.next, 'TSLA')).toBe(12);
  });
  it('lists every kind of change in a backup, and none when nothing changed', () => {
    const d = importOk(setup).next;
    const lines = (next: AppData) => { const r = readImport(makeBackup(next, today), d); if (!r.ok) throw new Error(r.error); return r.changes.map((c) => c.label); };
    // Key order must not matter.
    expect(lines({ ...d, scenarios: d.scenarios.map((x) => Object.fromEntries(Object.entries(x).reverse()) as typeof x) })).toEqual([]);
    expect(lines({ ...d, plan: { ...d.plan, lumpSums: [{ month: '2027-05', amountGbp: 10 }] } })).toEqual(['Lump sums']);
    expect(lines({ ...d, plan: { ...d.plan, annualIncrease: 0.05, stopAfter: '2030-01', mergerYear: 2030 } })).toEqual(['Yearly increase', 'Last contribution', 'Merger date']);
    expect(lines({ ...d, settings: { ...d.settings, inflation: { on: true, rate: 0.03 }, horizon: 2030 } })).toEqual(['Project up to', "Today's money"]);
    expect(lines({ ...d, settings: { ...d.settings, blend: { x: 100 } } })).toEqual(['Other settings']);
  });
  it('keeps balances hidden when restoring a backup made while they were shown', () => {
    const d = demoData();
    const r = readImport(makeBackup(d, today), { ...d, settings: { ...d.settings, hideBalances: true } });
    expect(r.ok && r.next.settings.hideBalances).toBe(true);
  });
  it('puts the built-in scenarios back when none can be used', () => {
    const d = importOk(setup).next;
    const only = { ...d, scenarios: [{ ...setup.scenarios[0]!, referenceOnly: true }] } as AppData;
    const r = loadData(JSON.parse(JSON.stringify(only)));
    if (!r.ok) throw new Error(r.error);
    expect(project(toInputs(r.data, today)).rows.every((x) => Number.isFinite(x.totalGbp))).toBe(true);
  });
});

describe('migration', () => {
  const old = () => {
    const d = structuredClone(demoData()) as unknown as Record<string, unknown> & { settings: Record<string, unknown> };
    delete d.purchases; delete d.snapshots; delete d.settings.tax;
    return { ...d, version: 1, holdings: { TSLA: 12, SPCX: 34 } };
  };
  it('upgrades version 1 without losing holdings', () => {
    const r = loadData(old());
    if (!r.ok) throw new Error(r.error);
    expect(r.data.version).toBe(2);
    expect([heldShares(r.data, 'TSLA'), heldShares(r.data, 'SPCX')]).toEqual([12, 34]);
    expect(r.data.purchases).toEqual([]);
  });
  it('loads data saved before red screen mode existed', () => {
    const d = structuredClone(demoData()) as unknown as { settings: Record<string, unknown> };
    delete d.settings.redScreen;
    const r = loadData(d);
    expect(r.ok && r.data.settings.redScreen).toBe(false);
  });
  it('refuses newer or damaged data', () => {
    expect(loadData({ version: 99 }).ok).toBe(false);
    expect(loadData({ ...demoData(), holdings: null }).ok).toBe(false);
    expect(loadData(null).ok).toBe(false);
  });
});

describe('prices', () => {
  it('never goes back in time, skips the future, and leaves manual prices in charge', () => {
    const d = demoData();
    expect(applyQuotes(d, { TSLA: { value: 1, date: '2026-01-01' } }, today)).toBe(d);
    expect(applyQuotes(d, { TSLA: { value: 1, date: '2030-01-01' } }, today)).toBe(d);
    const manual: AppData = { ...d, prices: { ...d.prices, TSLA: { ...d.prices.TSLA, manual: { value: 5, date: today } } } };
    const next = applyQuotes(manual, { TSLA: { value: 410, date: '2026-12-28' } }, today);
    expect(next.prices.TSLA.value).toBe(410);
    expect(toInputs(next, today).prices.TSLA).toBe(5);
  });
  it('counts days', () => expect(daysBetween('2026-12-25', '2026-12-29')).toBe(4));
});

describe('tracking', () => {
  it('purchases raise holdings and give a cost basis', () => {
    const p = { id: '1', date: today, stock: 'TSLA' as const, shares: 2, priceUsd: 260, fx: 1.3, account: 'isa' as const, alreadyHeld: false };
    const d = { ...demoData(), purchases: [p, { ...p, id: '2', shares: 3, alreadyHeld: true }] };
    expect(heldShares(d, 'TSLA')).toBe(12);
    expect(costBasis(d, 'TSLA')).toMatchObject({ costGbp: 1000, shares: 5 });
  });
});

it('extras are neutral in the demo', () => {
  const d = demoData();
  const i = toInputs(d, today);
  const bare = { ...i, contributions: { monthlyGbp: i.contributions.monthlyGbp, splitSpacex: i.contributions.splitSpacex }, futureFx: undefined };
  expect(project(i)).toEqual(project(bare));
});

describe('store', () => {
  beforeEach(() => { localStorage.clear(); vi.resetModules(); vi.useFakeTimers(); });
  afterEach(() => vi.useRealTimers());
  const monthly = (n: number) => (d: AppData) => ({ ...d, plan: { ...d.plan, monthlyGbp: n } });
  it('saves, reloads, undoes and redoes, and joins drags', async () => {
    const s = await import('./store.ts');
    s.update(monthly(210), 'Monthly amount', 'm');
    s.update(monthly(220), 'Monthly amount', 'm');
    vi.advanceTimersByTime(1500);
    s.update(monthly(300), 'Monthly amount', 'm');
    vi.advanceTimersByTime(300);
    expect(JSON.parse(localStorage.getItem(s.KEY)!).plan.monthlyGbp).toBe(300);
    s.undo();
    expect(s.getState().data.plan.monthlyGbp).toBe(220);
    s.undo();
    expect(s.getState().data.plan.monthlyGbp).toBe(200);
    s.redo();
    expect(s.getState().data.plan.monthlyGbp).toBe(220);
  });
  it('does not uncover balances, change the look or bring back old prices on undo', async () => {
    const s = await import('./store.ts');
    s.update(monthly(300), 'Monthly amount');
    s.update((d) => applyQuotes({ ...d, settings: { ...d.settings, hideBalances: true, theme: 'dark', focusYear: 2040 } }, { TSLA: { value: 999, date: '2026-12-28' } }, today));
    s.undo();
    const { plan, settings, prices } = s.getState().data;
    expect([plan.monthlyGbp, settings.hideBalances, settings.theme, settings.focusYear, prices.TSLA.value]).toEqual([200, true, 'dark', 2040, 999]);
    s.update((d) => ({ ...d, settings: { ...d.settings, hideBalances: false } }));
    s.redo();
    expect([s.getState().data.plan.monthlyGbp, s.getState().data.settings.hideBalances]).toEqual([300, false]);
  });
  it('still brings back a manual price on undo', async () => {
    const s = await import('./store.ts');
    const manual = (value: number | null) => (d: AppData) => ({ ...d, prices: { ...d.prices, TSLA: { ...d.prices.TSLA, manual: value ? { value, date: today } : null } } });
    s.update(manual(500), 'Manual price');
    s.update(manual(null), 'Reset price');
    s.undo();
    expect(s.getState().data.prices.TSLA.manual?.value).toBe(500);
  });
  it('never saves something it could not read back', async () => {
    const s = await import('./store.ts');
    s.update(monthly(300), 'Monthly amount');
    s.flush();
    s.update(monthly(-1), 'Monthly amount');
    s.flush();
    expect(s.getState().problem).toContain('cannot be saved');
    expect(JSON.parse(localStorage.getItem(s.KEY)!).plan.monthlyGbp).toBe(300);
    s.undo();
    s.flush();
    expect(s.getState().problem).toBeNull();
  });
  it('leaves unreadable data alone when there is no room for a copy', async () => {
    const bad = '{"version":2,"oops":true}';
    localStorage.setItem('trading-projections:data', bad);
    const real = Storage.prototype.setItem;
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, x: string) { if (k.includes('damaged') || k.includes('unread')) throw new Error('full'); real.call(this, k, x); });
    const s = await import('./store.ts');
    if (localStorage.getItem(s.DAMAGED_KEY)) throw new Error('the copy should have failed');
    s.update(monthly(300), 'Monthly amount');
    s.flush();
    expect(localStorage.getItem(s.KEY)).toBe(bad);
    expect(s.unreadable()).toBe(bad);
    s.unlock();
    s.update(monthly(310), 'Monthly amount');
    s.flush();
    expect(JSON.parse(localStorage.getItem(s.KEY)!).plan.monthlyGbp).toBe(310);
    full.mockRestore();
  });
  it('keeps undo when another tab changes only the look', async () => {
    const s = await import('./store.ts');
    s.update(monthly(300), 'Monthly amount');
    s.flush();
    const tell = (d: AppData) => { const newValue = JSON.stringify(d); localStorage.setItem(s.KEY, newValue); window.dispatchEvent(new StorageEvent('storage', { key: s.KEY, newValue })); };
    const d = s.getState().data;
    tell({ ...d, settings: { ...d.settings, theme: 'dark' } });
    expect([s.getState().data.settings.theme, s.getState().past.length]).toEqual(['dark', 1]);
    tell(monthly(400)(d));
    expect([s.getState().data.plan.monthlyGbp, s.getState().past.length]).toEqual([400, 0]);
  });
  it('keeps a copy of unreadable data', async () => {
    localStorage.setItem('trading-projections:data', '{"version":2,"oops":true}');
    const s = await import('./store.ts');
    expect(s.getState().problem).toBeTruthy();
    expect(localStorage.getItem(s.DAMAGED_KEY)).toContain('oops');
  });
});
