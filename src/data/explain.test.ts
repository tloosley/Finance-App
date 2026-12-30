import { describe, expect, it } from 'vitest';
import { demoData } from './defaults.ts';
import { toInputs } from './select.ts';
import { explainPrice, geometricPath, project, sensitivity, spacexSharesAt, type DriverScenario, type FairValueScenario, type ProjectionInputs, type Scenario } from '../engine/index.ts';

const base = toInputs(demoData(), '2026-12-29');
const long: ProjectionInputs = { ...base, timeline: { mode: 'live', today: '2026-12-29', horizon: 2046 } };
const using = (s: Scenario, extra: Partial<ProjectionInputs> = {}): ProjectionInputs => ({ ...long, scenarios: { TSLA: s, SPCX: s }, ...extra });
const drivers = demoData().scenarios.find((s) => s.id === 'claude-base') as DriverScenario;
const growth: Scenario = { kind: 'growth', id: 'g', name: 'G', origin: 'user', tslaGrowth: 0.08, spcxGrowth: 0.05 };
const fair: FairValueScenario = { kind: 'fairValue', id: 'f', name: 'F', origin: 'user', anchorYears: [2026, 2036, 2046], teslaBn: [1000, 2000, 4000], spacexBn: [1000, 3000, 9000] };
const spreadsheet = { mode: 'spreadsheet', monthsRemaining: 2, horizon: 2046 } as const;

describe('how a price is reached', () => {
  const cases: [string, ProjectionInputs][] = [
    ['drivers', using(drivers)], ['drivers, spreadsheet', using(drivers, { timeline: spreadsheet })], ['growth', using(growth)],
    ['company values', using(fair)], ['company values, spreadsheet', using(fair, { timeline: spreadsheet })],
    ['company values, chosen year', using(fair, { catchUp: { kind: 'year', year: 2030 } })], ['company values, never', using(fair, { catchUp: { kind: 'never', growth: 0.07 } })],
  ];
  it.each(cases)('agrees with the projection in every year: %s', (_, input) => {
    for (const row of project(input).rows.slice(1)) {
      for (const stock of ['TSLA', 'SPCX'] as const) {
        const year = row.column.year!;
        const e = explainPrice(input, stock, year);
        expect(e.price).toBeCloseTo(row.price[stock], 8);
        if (e.kind === 'point') expect(e.to).toMatchObject({ year, price: expect.closeTo(row.price[stock], 6) });
        if (e.kind === 'between') {
          expect(e.from.year ?? 0).toBeLessThan(year);
          expect(e.to!.year!).toBeGreaterThan(year);
          // The two points named must really lead to this price.
          const month = (y: number | null) => (y === null ? 0 : project(input).rows.find((r) => r.column.year === y)!.column.months);
          expect(geometricPath([{ month: month(e.from.year), value: e.from.price }, { month: month(e.to!.year), value: e.to!.price }], row.column.months)).toBeCloseTo(e.price, 6);
        }
        if (e.kind === 'after' && e.from.year !== null) expect(e.from.price * (1 + e.rate) ** (year - e.from.year)).toBeCloseTo(e.price, 5);
        if (e.company) expect(e.company.valueBn / e.company.sharesBn).toBeCloseTo(e.price, 8);
      }
    }
  });
  it('names the right figures', () => {
    expect(explainPrice(using(drivers), 'TSLA', 2029)).toMatchObject({ kind: 'point', working: { year: 2029 } });
    expect(explainPrice(using(drivers), 'TSLA', 2034)).toMatchObject({ kind: 'between', from: { year: 2033 }, to: { year: 2036 }, working: { year: 2036 } });
    expect(explainPrice(using(drivers), 'TSLA', 2027)).toMatchObject({ kind: 'between', from: { year: null } });
    expect(explainPrice(using(drivers), 'TSLA', 2040)).toMatchObject({ kind: 'after', from: { year: 2036 }, rate: expect.closeTo(drivers.growthAfter, 9) });
    expect(explainPrice(using(growth), 'SPCX', 2030)).toMatchObject({ kind: 'after', from: { year: null }, rate: expect.closeTo(0.05, 9), working: null, company: null });
    expect(explainPrice(using(fair, { catchUp: { kind: 'year', year: 2030 } }), 'TSLA', 2028)).toMatchObject({ kind: 'between', from: { year: null }, to: { year: 2030 }, company: null });
    expect(explainPrice(using(fair, { catchUp: { kind: 'never', growth: 0.07 } }), 'TSLA', 2028)).toMatchObject({ kind: 'after', from: { year: null }, rate: expect.closeTo(0.07, 9) });
  });
});

describe('merger date', () => {
  const merge = (year: number | null) => project({ ...base, merger: { ...base.merger, year } });
  const last = merge(null).rows.at(-1)!.column.year!;
  it('does not merge at all when the date is after the last year', () => {
    const p = merge(last + 3);
    expect(p.merger.completionIndex).toBeNull();
    for (const r of p.rows) { expect(r.merged.active).toBe(false); expect(r.merged.valueGbp).toBe(r.totalGbp); }
  });
  it('counts a date that has passed as today', () => expect(merge(2020)).toEqual(merge(null)));
  it('merges in the last year when asked to', () => expect(merge(last).rows.map((r) => r.merged.active)).toEqual(merge(last).rows.map((r) => r.column.year === last)));
});

describe('SpaceX share count after the last anchor', () => {
  it('keeps the early rate until the early years end', () => {
    const s: DriverScenario = { ...drivers, earlyDilutionYears: 15, spacex: { ...drivers.spacex, dilutionEarly: 0.03, dilutionLate: 0.01 } };
    const input = using(s, { timeline: spreadsheet, company: { ...base.company, baseYear: 2026 } });
    for (const r of project(input).rows.slice(1).filter((x) => x.column.year! >= 2036)) expect(r.companySharesBn.SPCX).toBeCloseTo(spacexSharesAt(s, input.company, r.column.year!), 6);
  });
});

it('shows less dilution as the better side of the bar', () => {
  const bars = sensitivity(using(drivers), 2036, 'separate').bars.filter((b) => b.id.startsWith('dilution'));
  expect(bars.length).toBeGreaterThan(0);
  for (const b of bars) expect(b.low).toBeGreaterThan(b.high);
});
