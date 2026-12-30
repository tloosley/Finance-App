import { geometricPath, type Point } from './interpolate.ts';
import { firstYear, monthsBetween, monthsToYearEnd, parseYearMonth, startMonth } from './time.ts';
import type { CatchUp, CompanyInputs, DriverScenario, FairValueScenario, Scenario, Stock, TimelineInput } from './types.ts';

export interface AnchorWorking {
  year: number;
  revenueBn: number;
  profitBn: number;
  sharesBn: number;
  eps: number;
  forwardPE: number;
  price: number;
  marketCapTn: number;
}

export interface TeslaAnchorWorking extends AnchorWorking {
  tranches: number;
  impliedTranches: number;
  tranchesAgree: boolean;
}

/** CEO-award tranches implied by market cap in $tn: $2tn to $6.5tn in $0.5tn steps, then $7.5tn and $8.5tn. */
export function impliedTranches(marketCapTn: number): number {
  if (marketCapTn < 2) return 0;
  if (marketCapTn < 7.5) return Math.min(10, 1 + Math.floor((marketCapTn - 2) / 0.5));
  return marketCapTn < 8.5 ? 11 : 12;
}

const at = (values: readonly number[], i: number): number => values[i] ?? NaN;

export function spacexSharesAt(s: DriverScenario, c: CompanyInputs, year: number): number {
  const t = year - c.baseYear;
  return (
    c.spacexSharesBn *
    (1 + s.spacex.dilutionEarly) ** Math.min(t, s.earlyDilutionYears) *
    (1 + s.spacex.dilutionLate) ** Math.max(t - s.earlyDilutionYears, 0)
  );
}

export function spacexWorking(s: DriverScenario, c: CompanyInputs): AnchorWorking[] {
  return s.anchorYears.map((year, i) =>
    working(year, at(s.spacex.revenueBn, i), at(s.spacex.netMargin, i), spacexSharesAt(s, c, year), at(s.spacex.forwardPE, i)),
  );
}

export function teslaWorking(s: DriverScenario, c: CompanyInputs): TeslaAnchorWorking[] {
  return s.anchorYears.map((year, i) => {
    const tranches = at(s.tesla.tranches, i);
    const shares = c.teslaSharesBn * (1 + s.tesla.dilution) ** (year - c.baseYear) + tranches * c.sharesPerTrancheBn;
    const w = working(year, at(s.tesla.revenueBn, i), at(s.tesla.netMargin, i), shares, at(s.tesla.forwardPE, i));
    const implied = impliedTranches(w.marketCapTn);
    return { ...w, tranches, impliedTranches: implied, tranchesAgree: implied === tranches };
  });
}

function working(year: number, revenueBn: number, margin: number, sharesBn: number, forwardPE: number): AnchorWorking {
  const profitBn = revenueBn * margin;
  const eps = profitBn / sharesBn;
  const price = eps * forwardPE;
  return { year, revenueBn, profitBn, sharesBn, eps, forwardPE, price, marketCapTn: (price * sharesBn) / 1000 };
}

export function currentSharesBn(stock: Stock, c: CompanyInputs): number {
  return stock === 'TSLA' ? c.teslaSharesBn : c.spacexSharesBn;
}

/** The year-end at which a live fair-value path meets the fair-value curve. */
export function resolveCatchUpYear(t: TimelineInput, catchUp: CatchUp): number | null {
  if (catchUp.kind === 'never') return null;
  if (catchUp.kind === 'year' && monthsToYearEnd(t, catchUp.year) > 0) return catchUp.year;
  return startMonth(t).year + 1;
}

function fairValuePath(s: FairValueScenario, stock: Stock, t: TimelineInput, today: number, c: CompanyInputs, catchUp: CatchUp) {
  const values = stock === 'TSLA' ? s.teslaBn : s.spacexBn;
  const anchors: Point[] = s.anchorYears.map((year, i) => ({
    month: monthsToYearEnd(t, year),
    value: at(values, i) / currentSharesBn(stock, c),
  }));
  if (t.mode === 'spreadsheet') {
    const points = [{ month: 0, value: today }, ...anchors];
    return (month: number) => (month === 0 ? today : geometricPath(points, month));
  }
  if (catchUp.kind === 'never') {
    return (month: number) => geometricPath([{ month: 0, value: today }], month, catchUp.growth);
  }
  const fair = (month: number) => geometricPath(anchors, month);
  const meet = monthsToYearEnd(t, resolveCatchUpYear(t, catchUp) ?? firstYear(t));
  const approach = [{ month: 0, value: today }, { month: meet, value: fair(meet) }];
  return (month: number) => (month <= meet ? geometricPath(approach, month) : fair(month));
}

export interface StockPath {
  price: (month: number) => number;
  sharesBn: (month: number) => number;
}

export function stockPath(
  s: Scenario,
  stock: Stock,
  t: TimelineInput,
  today: number,
  c: CompanyInputs,
  catchUp: CatchUp = { kind: 'default' },
): StockPath {
  const base = currentSharesBn(stock, c);
  if (s.kind === 'growth') {
    const g = stock === 'TSLA' ? s.tslaGrowth : s.spcxGrowth;
    return { price: (m) => geometricPath([{ month: 0, value: today }], m, g), sharesBn: () => base };
  }
  if (s.kind === 'fairValue') {
    return { price: fairValuePath(s, stock, t, today, c, catchUp), sharesBn: () => base };
  }
  const anchors = (stock === 'TSLA' ? teslaWorking(s, c) : spacexWorking(s, c)).map((a) => ({
    month: monthsToYearEnd(t, a.year),
    price: a.price,
    shares: a.sharesBn,
  }));
  // Share counts keep their own timeline, starting on the date they were recorded.
  const recorded = t.mode === 'spreadsheet' ? 0 : Math.min(0, monthsBetween(startMonth(t), parseYearMonth(c.asOf)));
  const pricePoints: Point[] = [
    { month: 0, value: today },
    ...anchors.filter((a) => a.month > 0).map((a) => ({ month: a.month, value: a.price })),
  ];
  const sharePoints: Point[] = [
    { month: recorded, value: base },
    ...anchors.filter((a) => a.month > recorded).map((a) => ({ month: a.month, value: a.shares })),
  ];
  // Past the last known count, dilution carries on, and SpaceX changes rate when its early years end.
  const lastShares = sharePoints.at(-1)!;
  const grown = (month: number) => {
    const years = (month - monthsToYearEnd(t, c.baseYear)) / 12;
    if (stock === 'TSLA') return (1 + s.tesla.dilution) ** years;
    return (1 + s.spacex.dilutionEarly) ** Math.min(years, s.earlyDilutionYears) * (1 + s.spacex.dilutionLate) ** Math.max(years - s.earlyDilutionYears, 0);
  };
  return {
    price: (m) => geometricPath(pricePoints, m, s.growthAfter),
    sharesBn: (m) => (m <= lastShares.month ? geometricPath(sharePoints, m) : lastShares.value * (grown(m) / grown(lastShares.month))),
  };
}
