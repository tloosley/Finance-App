import { currentSharesBn, resolveCatchUpYear, spacexWorking, teslaWorking, stockPath, type AnchorWorking } from './scenarios.ts';
import { monthsToYearEnd } from './time.ts';
import type { ProjectionInputs, Stock } from './types.ts';

export interface PricePoint {
  /** null is today. */
  year: number | null;
  price: number;
}

export interface PriceStory {
  price: number;
  /** 'point' when the scenario sets this year's price itself; otherwise it sits between two points or after the last one. */
  kind: 'point' | 'between' | 'after';
  /** The points on either side. `to` is missing after the last one. */
  from: PricePoint;
  to: PricePoint | null;
  /** Steady yearly growth between the points, or after the last one. */
  rate: number;
  /** Revenue, margin and P/E behind the nearest point ahead, or the last one. */
  working: AnchorWorking | null;
  /** Whole-company value and share count, for scenarios built from company values. */
  company: { valueBn: number; sharesBn: number } | null;
}

/** Says how a scenario reaches one stock's price at the end of a year. Uses the same path as the projection. */
export function explainPrice(input: ProjectionInputs, stock: Stock, year: number): PriceStory {
  const t = input.timeline;
  const s = input.scenarios[stock];
  const c = input.company;
  const today = input.prices[stock];
  const path = stockPath(s, stock, t, today, c, input.catchUp);
  const month = monthsToYearEnd(t, year);
  const price = path.price(month);
  const point = (y: number): PricePoint => ({ year: y, price: path.price(monthsToYearEnd(t, y)) });
  const start: PricePoint = { year: null, price: today };

  const works = s.kind === 'drivers' ? (stock === 'TSLA' ? teslaWorking(s, c) : spacexWorking(s, c)) : [];
  let points: PricePoint[] = [start];
  if (s.kind === 'drivers') points = [start, ...works.filter((w) => monthsToYearEnd(t, w.year) > 0).map((w) => ({ year: w.year, price: w.price }))];
  if (s.kind === 'fairValue' && t.mode === 'spreadsheet') points = [...(monthsToYearEnd(t, s.anchorYears[0]!) > 0 ? [start] : []), ...s.anchorYears.map(point)];
  if (s.kind === 'fairValue' && t.mode === 'live') {
    const meet = resolveCatchUpYear(t, input.catchUp ?? { kind: 'default' });
    if (meet !== null) points = [start, point(meet), ...s.anchorYears.filter((y) => y > meet).map(point)];
  }

  const i = points.findIndex((p) => p.year === year);
  const next = points.findIndex((p) => p.year !== null && p.year > year);
  const kind = i >= 0 ? 'point' : next > 0 ? 'between' : 'after';
  const from = kind === 'point' ? points[Math.max(0, i - 1)]! : kind === 'between' ? points[next - 1]! : points.at(-1)!;
  const to = kind === 'point' ? points[i]! : kind === 'between' ? points[next]! : null;
  const working = works.find((w) => w.year === (to ?? from).year) ?? null;
  // On or past the fair-value curve, the price is a company value shared out.
  const onCurve = s.kind === 'fairValue' && points.length > 1 && year >= (points.find((p) => p.year !== null)?.year ?? Infinity);
  return {
    price, kind, from, to,
    rate: (path.price(month) / path.price(month - 1)) ** 12 - 1,
    working,
    company: onCurve ? { valueBn: price * currentSharesBn(stock, c), sharesBn: currentSharesBn(stock, c) } : null,
  };
}
