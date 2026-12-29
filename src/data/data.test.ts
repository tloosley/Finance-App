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
  it('keeps a copy of unreadable data', async () => {
    localStorage.setItem('trading-projections:data', '{"version":2,"oops":true}');
    const s = await import('./store.ts');
    expect(s.getState().problem).toBeTruthy();
    expect(localStorage.getItem(s.DAMAGED_KEY)).toContain('oops');
  });
});
