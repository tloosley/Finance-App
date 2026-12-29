import { describe, expect, it } from 'vitest';
import {
  blend, breakEven, buildColumns, capitalGainsTax, contributionsByPeriod, flatReturn, geometricPath, impliedTranches, monthlyNeeded,
  monthsToYearEnd, project, realityCheck, resolveCatchUpYear, rowForYear, sensitivity, stockPath, teslaWorking, toTodaysMoney, yearReaching,
  type CompanyInputs, type DriverScenario, type FairValueScenario, type GrowthScenario, type ProjectionInputs, type TimelineInput,
} from './index.ts';

// Everything here is fictional and round.
const company: CompanyInputs = { spacexSharesBn: 10, teslaSharesBn: 4, sharesPerTrancheBn: 0.05, asOf: '2026-10-20', baseYear: 2026 };
const drivers: DriverScenario = {
  kind: 'drivers', id: 'd', name: 'Drivers', origin: 'user', anchorYears: [2029, 2031, 2033, 2036], earlyDilutionYears: 4, growthAfter: 0.05,
  spacex: { revenueBn: [100, 200, 300, 400], netMargin: [0.1, 0.2, 0.2, 0.25], forwardPE: [50, 40, 30, 20], dilutionEarly: 0.1, dilutionLate: 0.05 },
  tesla: { revenueBn: [100, 200, 300, 400], netMargin: [0.1, 0.1, 0.2, 0.2], forwardPE: [40, 40, 35, 30], dilution: 0.01, tranches: [0, 0, 1, 2] },
};
const fair: FairValueScenario = { kind: 'fairValue', id: 'f', name: 'Fair', origin: 'user', anchorYears: [2026, 2036, 2046], spacexBn: [2000, 4000, 8000], teslaBn: [1600, 3200, 6400] };
const flat: GrowthScenario = { kind: 'growth', id: 'g', name: 'Flat', origin: 'user', tslaGrowth: 0, spcxGrowth: 0 };
const sheet: TimelineInput = { mode: 'spreadsheet', monthsRemaining: 2, horizon: 2038 };
const live = (today: string, horizon = 2038): TimelineInput => ({ mode: 'live', today, horizon });
const inputs = (over: Partial<ProjectionInputs> = {}): ProjectionInputs => ({
  timeline: sheet, prices: { TSLA: 200, SPCX: 100, GBPUSD: 1.25 }, shares: { TSLA: 10, SPCX: 20 }, company,
  scenarios: { TSLA: flat, SPCX: flat }, contributions: { monthlyGbp: 100, splitSpacex: 0.5 },
  merger: { mergedSharesBn: 5, terms: { kind: 'market' } }, ...over,
});

describe('interpolation', () => {
  it('is geometric between anchors and grows after the last', () => {
    const pts = [{ month: 0, value: 100 }, { month: 24, value: 400 }];
    expect(geometricPath(pts, 12)).toBeCloseTo(200, 10);
    expect(geometricPath(pts, 36, 0.1)).toBeCloseTo(440, 10);
    expect(geometricPath(pts, 36)).toBeCloseTo(800, 10);
  });
});

describe('spreadsheet mode', () => {
  it('has the workbook columns', () => {
    const c = buildColumns(sheet);
    expect(c.map((x) => x.year)).toEqual([null, ...Array.from({ length: 13 }, (_, i) => 2026 + i)]);
    expect(c.slice(0, 4).map((x) => x.months)).toEqual([0, 2, 14, 26]);
    expect(c.slice(1, 4).map((x) => x.periodMonths)).toEqual([2, 12, 12]);
  });
  it('buys at the average of opening and closing prices, by hand', () => {
    const g: GrowthScenario = { ...flat, tslaGrowth: 0.21, spcxGrowth: 0.21 };
    const p = project(inputs({ scenarios: { TSLA: g, SPCX: g } }));
    const close = 200 * 1.21 ** (2 / 12);
    expect(p.rows[1]!.shares.TSLA).toBeCloseTo(10 + (2 * 100 * 1.25 * 0.5) / ((200 + close) / 2), 10);
    expect(p.rows[0]!.totalGbp).toBe(3200);
    expect(p.rows[2]!.paidInGbp).toBe(3200 + 1400);
  });
  it('flat prices give no gain', () => {
    for (const r of project(inputs()).rows) { expect(r.gainGbp).toBeCloseTo(0, 6); expect(r.merged.gainGbp).toBeCloseTo(0, 6); }
  });
  it('reaches the fair value at the end of 2026 and hits driver anchors exactly', () => {
    const p = project(inputs({ scenarios: { TSLA: fair, SPCX: drivers } }));
    expect(p.rows[1]!.price.TSLA).toBeCloseTo(400, 10);
    // 2029: 100 × 10% ÷ (10 × 1.1³) × 50
    expect(rowForYear(p, 2029).price.SPCX).toBeCloseTo((100 * 0.1 * 50) / (10 * 1.1 ** 3), 10);
    // Company shares grow at the late dilution rate after the last anchor, not the price rate.
    expect(rowForYear(p, 2038).companySharesBn.SPCX / rowForYear(p, 2036).companySharesBn.SPCX).toBeCloseTo(1.05 ** 2, 10);
    expect(rowForYear(p, 2038).price.SPCX / rowForYear(p, 2036).price.SPCX).toBeCloseTo(1.05 ** 2, 10);
  });
});

describe('merger', () => {
  it('is value-neutral at the market ratio', () => expect(project(inputs()).merger.dayOneGbp).toBeCloseTo(0, 8));
  it('applies a fixed split', () => {
    const m = project(inputs({ merger: { mergedSharesBn: 5, terms: { kind: 'fixed', spacexShare: 0.4 } } })).merger;
    expect(m.perTSLA).toBeCloseTo((0.6 * 5) / 4, 12);
    expect(m.perSPCX).toBeCloseTo((0.4 * 5) / 10, 12);
    // Caps are $800bn and $1,000bn, so a merged share is $360.
    expect(m.mergedValueGbp).toBeCloseTo(((10 * 0.75 + 20 * 0.2) * 360) / 1.25, 8);
  });
  it('can complete at a later year-end, holding both stocks until then', () => {
    const i = inputs({ scenarios: { TSLA: drivers, SPCX: fair } });
    const p = project({ ...i, merger: { ...i.merger, year: 2030 } });
    expect(p.merger.dayOneGbp).toBeCloseTo(0, 6);
    expect(rowForYear(p, 2029).merged.active).toBe(false);
    expect(rowForYear(p, 2029).merged.valueGbp).toBe(rowForYear(p, 2029).totalGbp);
    expect(rowForYear(p, 2030).merged.active).toBe(true);
  });
});

describe('award tranches', () => {
  it.each([[1.99, 0], [2, 1], [2.5, 2], [6.5, 10], [7.4, 10], [7.5, 11], [8.49, 11], [8.5, 12]])('$%stn implies %i', (cap, n) => expect(impliedTranches(cap)).toBe(n));
  it('flags a mismatch', () => {
    const w = teslaWorking(drivers, company);
    expect(w.map((a) => a.impliedTranches)).toEqual([0, 0, 1, 1]);
    expect(w.map((a) => a.tranchesAgree)).toEqual([true, true, true, false]);
  });
});

describe('live mode dates', () => {
  const head = (d: string) => buildColumns(live(d)).slice(1, 3).map((c) => [c.year, c.months, c.periodMonths]);
  it.each([
    ['2026-10-20', [[2026, 2, 2], [2027, 14, 12]]],
    ['2026-10-31', [[2026, 2, 2], [2027, 14, 12]]],
    ['2026-11-01', [[2026, 1, 1], [2027, 13, 12]]],
    ['2026-12-01', [[2027, 12, 12], [2028, 24, 12]]],
    ['2026-12-31', [[2027, 12, 12], [2028, 24, 12]]],
    ['2027-01-01', [[2027, 11, 11], [2028, 23, 12]]],
    ['2030-05-15', [[2030, 7, 7], [2031, 19, 12]]],
    ['2037-01-01', [[2037, 11, 11], [2038, 23, 12]]],
  ])('%s', (d, want) => expect(head(d)).toEqual(want));
  it('equals spreadsheet mode for driver scenarios in the month the workbook was written', () => {
    const s = { scenarios: { TSLA: drivers, SPCX: drivers } };
    const a = project(inputs(s)).rows.map((r) => r.merged.valueGbp);
    const b = project(inputs({ ...s, timeline: live('2026-10-20') })).rows.map((r) => r.merged.valueGbp);
    b.forEach((v, i) => expect(v).toBeCloseTo(a[i]!, 8));
  });
  it('drops anchors that have passed', () => {
    for (const d of ['2030-01-01', '2034-06-01']) {
      const path = stockPath(drivers, 'TSLA', live(d), 300, company);
      const w = teslaWorking(drivers, company).find((a) => monthsToYearEnd(live(d), a.year) > 0)!;
      expect(path.price(0)).toBe(300);
      expect(path.price(monthsToYearEnd(live(d), w.year))).toBeCloseTo(w.price, 8);
    }
    expect(stockPath(drivers, 'TSLA', live('2037-03-01'), 300, company).price(12)).toBeCloseTo(315, 10);
  });
  it('keeps the company share count on its original timeline as months pass', () => {
    const at = (d: string, year: number) => stockPath(drivers, 'SPCX', live(d), 100, company).sharesBn(monthsToYearEnd(live(d), year));
    for (const y of [2028, 2030, 2036, 2040]) for (const d of ['2027-01-01', '2027-12-31']) expect(at(d, y)).toBeCloseTo(at('2026-10-20', y), 10);
    expect(at('2032-02-01', 2040)).toBeCloseTo(at('2026-10-20', 2040), 10);
    expect(at('2037-02-01', 2040)).toBeCloseTo(at('2026-10-20', 2040), 10);
    expect(stockPath(drivers, 'SPCX', live('2028-10-01'), 100, company).sharesBn(0)).toBeGreaterThan(company.spacexSharesBn);
  });
  it('is unaffected by the day of the month', () => {
    const v = (d: string) => project(inputs({ timeline: live(d) })).rows.at(-1)!.totalGbp;
    expect(v('2027-03-01')).toBe(v('2027-03-31'));
  });
});

describe('fair-value catch-up', () => {
  const t = live('2026-10-20', 2046);
  const p = (c: Parameters<typeof stockPath>[5]) => stockPath(fair, 'TSLA', t, 200, company, c);
  const m = (y: number) => monthsToYearEnd(t, y);
  it('defaults to the end of next year, then follows the curve', () => {
    expect(resolveCatchUpYear(t, { kind: 'default' })).toBe(2027);
    const path = p({ kind: 'default' });
    expect(path.price(m(2027))).toBeCloseTo(400 * 2 ** 0.1, 8);
    expect(path.price(m(2026))).toBeCloseTo(200 * ((400 * 2 ** 0.1) / 200) ** (2 / 14), 8);
    expect(path.price(m(2036))).toBeCloseTo(800, 8);
    expect(path.price(m(2046))).toBeCloseTo(1600, 8);
  });
  it('can be later, or never', () => {
    expect(p({ kind: 'year', year: 2036 }).price(m(2031))).toBeLessThan(p({ kind: 'default' }).price(m(2031)));
    expect(p({ kind: 'year', year: 2036 }).price(m(2036))).toBeCloseTo(800, 8);
    expect(p({ kind: 'never', growth: 0.1 }).price(24)).toBeCloseTo(242, 8);
  });
  it('rolls on when the chosen year has passed', () => {
    expect(resolveCatchUpYear(live('2028-12-05'), { kind: 'year', year: 2028 })).toBe(2029);
    expect(resolveCatchUpYear(live('2026-12-29'), { kind: 'default' })).toBe(2027);
  });
  it('still follows the curve after 2036', () => {
    const late = live('2037-06-01', 2046);
    expect(stockPath(fair, 'TSLA', late, 500, company).price(monthsToYearEnd(late, 2046))).toBeCloseTo(1600, 8);
  });
});

describe('contribution changes', () => {
  const cols = buildColumns(sheet);
  const run = (c: object) => contributionsByPeriod({ monthlyGbp: 100, splitSpacex: 0, ...c }, sheet, cols).slice(1, 5);
  it('is neutral by default', () => expect(run({})).toEqual([200, 1200, 1200, 1200]));
  it('raises every January', () => run({ annualIncrease: 0.1 }).forEach((v, i) => expect(v).toBeCloseTo([200, 1320, 1452, 1597.2][i]!, 8)));
  it('adds lump sums in the right year and ignores past ones', () => expect(run({ lumpSums: [{ month: '2027-01', amountGbp: 5000 }, { month: '2026-10', amountGbp: 9 }, { month: '2026-12', amountGbp: 7 }] })).toEqual([207, 6200, 1200, 1200]));
  it('pauses and stops', () => {
    expect(run({ pause: { from: '2026-12', to: '2027-03' } })).toEqual([100, 900, 1200, 1200]);
    expect(run({ stopAfter: '2028-06' })).toEqual([200, 1200, 600, 0]);
  });
});

describe('analysis', () => {
  const i = inputs({ scenarios: { TSLA: drivers, SPCX: fair } });
  const p = project(i);
  it('goal finder round-trips', () => {
    for (const view of ['separate', 'merged'] as const) {
      const monthly = monthlyNeeded(i, 80_000, 2034, view)!;
      const row = rowForYear(project({ ...i, contributions: { ...i.contributions, monthlyGbp: monthly } }), 2034);
      expect(view === 'merged' ? row.merged.valueGbp : row.totalGbp).toBeCloseTo(80_000, 4);
    }
    expect(monthlyNeeded(i, 1, 2034, 'separate')).toBe(0);
    expect(yearReaching(p, 1, 'separate')).toBe('now');
    expect(yearReaching(p, 1e12, 'separate')).toBeNull();
  });
  it('blend averages and brackets', () => {
    const b = blend(i, [{ scenario: fair, weight: 25 }, { scenario: flat, weight: 75 }], 'separate')!;
    const one = (s: typeof fair | typeof flat) => project({ ...i, scenarios: { TSLA: s, SPCX: s } }).rows.at(-1)!.totalGbp;
    expect(b.weighted.at(-1)).toBeCloseTo(0.25 * one(fair) + 0.75 * one(flat), 6);
    expect(b.low.at(-1)).toBeCloseTo(one(flat), 6);
    expect(b.high.at(-1)).toBeCloseTo(one(fair), 6);
  });
  it('break-even price recovers what was paid in', () => {
    const b = breakEven(p, i, 2032);
    const row = rowForYear(p, 2032);
    expect(b.reduce((s, x) => s + (x.priceUsd! * row.shares[x.stock]) / row.fx, 0)).toBeCloseTo(row.paidInGbp, 6);
  });
  it('flat return: zero equals paid in', () => {
    flatReturn(p, 0).forEach((v, n) => expect(v).toBeCloseTo(p.rows[n]!.paidInGbp, 6));
    expect(flatReturn(p, 0.07).at(-1)!).toBeGreaterThan(p.rows.at(-1)!.paidInGbp);
  });
  it("today's money", () => {
    const real = toTodaysMoney(p, 0.03);
    expect(toTodaysMoney(p, 0)).toBe(p);
    expect(real.rows[0]!.totalGbp).toBe(p.rows[0]!.totalGbp);
    expect(real.rows[2]!.totalGbp).toBeCloseTo(p.rows[2]!.totalGbp / 1.03 ** (14 / 12), 8);
  });
  it('sensitivity is sorted and centred', () => {
    const s = sensitivity(i, 2036, 'separate');
    expect(s.base).toBeCloseTo(rowForYear(p, 2036).totalGbp, 8);
    const w = s.bars.map((b) => b.swing);
    expect(w).toEqual([...w].sort((a, b) => b - a));
    expect(s.bars.some((b) => b.id === 'revenueBn-TSLA')).toBe(true);
  });
  it('alternative FX is reached at the chosen year and is neutral when off', () => {
    const f = project({ ...i, futureFx: { rate: 1.5, byYear: 2028 } });
    expect(rowForYear(f, 2028).fx).toBeCloseTo(1.5, 10);
    expect(rowForYear(f, 2035).fx).toBeCloseTo(1.5, 10);
    expect(project({ ...i, futureFx: null })).toEqual(p);
  });
  it('reality check flags extremes', () => {
    expect(realityCheck(200, 4, 200, 12).warnings).toEqual([]);
    expect(realityCheck(5000, 4, 200, 24).warnings).toHaveLength(2);
  });
  it('tax uses the allowance and both bands', () => {
    const t = { basicRate: 0.1, higherRate: 0.2, allowanceGbp: 1000, basicBandLeftGbp: 2000 };
    expect(capitalGainsTax(10_000, 5_000, t)).toEqual({ gainGbp: 5000, taxableGbp: 4000, taxGbp: 600 });
    expect(capitalGainsTax(4_000, 5_000, t).taxGbp).toBe(0);
  });
});
