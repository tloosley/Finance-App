import { project } from './project.ts';
import type { DriverScenario, Projection, ProjectionInputs, Row, Scenario, Stock } from './types.ts';

export type View = 'separate' | 'merged';

export const valueOf = (row: Row, view: View): number => (view === 'merged' ? row.merged.valueGbp : row.totalGbp);
export const gainOf = (row: Row, view: View): number => (view === 'merged' ? row.merged.gainGbp : row.gainGbp);

export const rowForYear = (p: Projection, year: number): Row => {
  const rows = p.rows;
  return rows.find((r) => r.column.year === year) ?? (year < (rows[1]?.column.year ?? 0) ? rows[1]! : rows[rows.length - 1]!);
};

/** First projected year-end at which the value reaches the target; 'now' if already there. */
export function yearReaching(p: Projection, targetGbp: number, view: View): number | 'now' | null {
  const hit = p.rows.find((r) => valueOf(r, view) >= targetGbp);
  return hit ? (hit.column.year ?? 'now') : null;
}

/** Monthly amount needed to reach a target by a year. Value is linear in the monthly amount, so two runs solve it. */
export function monthlyNeeded(input: ProjectionInputs, targetGbp: number, year: number, view: View): number | null {
  const value = (monthlyGbp: number) =>
    valueOf(rowForYear(project({ ...input, contributions: { ...input.contributions, monthlyGbp } }), year), view);
  const base = value(0);
  if (base >= targetGbp) return 0;
  const slope = (value(1000) - base) / 1000;
  return slope > 0 ? (targetGbp - base) / slope : null;
}

export function annualGrowth(from: number, to: number, months: number): number | null {
  return months > 0 && from > 0 && to > 0 ? (to / from) ** (12 / months) - 1 : null;
}

export interface RealityCheck {
  marketCapTn: number;
  annualGrowth: number | null;
  warnings: string[];
}

export const EXTREME_CAP_TN = 10;
export const EXTREME_GROWTH = 0.4;
export const EXTREME_FALL = -0.2;

export function realityCheck(price: number, sharesBn: number, todayPrice: number, months: number): RealityCheck {
  const marketCapTn = (price * sharesBn) / 1000;
  const growth = annualGrowth(todayPrice, price, months);
  const warnings: string[] = [];
  if (marketCapTn >= EXTREME_CAP_TN) warnings.push(`Needs a company worth more than $${EXTREME_CAP_TN} trillion.`);
  if (growth !== null && growth >= EXTREME_GROWTH) warnings.push(`Needs growth above ${EXTREME_GROWTH * 100}% a year, every year.`);
  if (growth !== null && growth <= EXTREME_FALL) warnings.push(`Assumes falls of more than ${-EXTREME_FALL * 100}% a year.`);
  return { marketCapTn, annualGrowth: growth, warnings };
}

export interface Blend {
  weighted: number[];
  low: number[];
  high: number[];
  totalWeight: number;
}

/** Weighted average and range of outcomes, using the same scenario for both stocks in each run. */
export function blend(input: ProjectionInputs, parts: { scenario: Scenario; weight: number }[], view: View): Blend | null {
  const used = parts.filter((p) => p.weight > 0);
  if (used.length === 0) return null;
  const runs = used.map((p) =>
    project({ ...input, scenarios: { TSLA: p.scenario, SPCX: p.scenario } }).rows.map((r) => valueOf(r, view)),
  );
  const totalWeight = used.reduce((sum, p) => sum + p.weight, 0);
  const columns = runs[0]!.map((_, i) => runs.map((r) => r[i]!));
  return {
    weighted: columns.map((v) => v.reduce((sum, x, j) => sum + x * used[j]!.weight, 0) / totalWeight),
    low: columns.map((v) => Math.min(...v)),
    high: columns.map((v) => Math.max(...v)),
    totalWeight,
  };
}

export interface BreakEven {
  stock: Stock;
  priceUsd: number | null;
  projectedPrice: number;
}

/** Price at which each stock's holding is worth only what was paid in, given the shares projected for that year. */
export function breakEven(p: Projection, input: ProjectionInputs, year: number): BreakEven[] {
  const row = rowForYear(p, year);
  const start = p.rows[0]!;
  const contributed = row.paidInGbp - start.paidInGbp;
  return (['TSLA', 'SPCX'] as const).map((stock) => {
    const part = stock === 'SPCX' ? input.contributions.splitSpacex : 1 - input.contributions.splitSpacex;
    const paid = start.valueGbp[stock] + contributed * part;
    const shares = row.shares[stock];
    return { stock, priceUsd: shares > 0 ? (paid * row.fx) / shares : null, projectedPrice: row.price[stock] };
  });
}

export function mergedBreakEven(p: Projection, year: number): number | null {
  const row = rowForYear(p, year);
  return row.merged.shares ? (row.paidInGbp * row.fx) / row.merged.shares : null;
}

/** The same money, invested on the same dates, at a flat annual return. Each period's payments are spread evenly over its months. */
export function flatReturn(p: Projection, annualReturn: number): number[] {
  const g = (1 + annualReturn) ** (1 / 12);
  let value = p.rows[0]!.totalGbp;
  return p.rows.map((row, i) => {
    if (i === 0) return value;
    const n = row.column.periodMonths;
    value *= g ** n;
    if (n > 0) for (let k = 1; k <= n; k++) value += (row.contributedGbp / n) * g ** (n - k);
    return value;
  });
}

/** Restates £ amounts in today's money. Contributions are deflated from the middle of the period they were paid in. */
export function toTodaysMoney(p: Projection, inflation: number): Projection {
  if (inflation === 0) return p;
  let paid = 0;
  const rows = p.rows.map((r, i) => {
    const d = (1 + inflation) ** (-r.column.months / 12);
    const mid = (1 + inflation) ** (-(r.column.months - r.column.periodMonths / 2) / 12);
    paid = i === 0 ? r.paidInGbp : paid + r.contributedGbp * mid;
    const total = r.totalGbp * d;
    const merged = r.merged.valueGbp * d;
    return {
      ...r,
      valueGbp: { TSLA: r.valueGbp.TSLA * d, SPCX: r.valueGbp.SPCX * d },
      totalGbp: total,
      paidInGbp: paid,
      gainGbp: total - paid,
      merged: { ...r.merged, valueGbp: merged, gainGbp: merged - paid },
    };
  });
  return { ...p, rows };
}

export interface SensitivityBar {
  id: string;
  label: string;
  change: string;
  low: number;
  high: number;
  swing: number;
}

const scale = (values: number[], f: number) => values.map((v) => v * f);

/** Moves one input at a time and measures the chosen year's value. Sorted by size of effect. */
export function sensitivity(input: ProjectionInputs, year: number, view: View): { base: number; bars: SensitivityBar[] } {
  const run = (i: ProjectionInputs) => valueOf(rowForYear(project(i), year), view);
  const base = run(input);
  const bars: SensitivityBar[] = [];
  const add = (id: string, label: string, change: string, down: ProjectionInputs, up: ProjectionInputs) => {
    const low = run(down);
    const high = run(up);
    const swing = Math.abs(high - low);
    if (Number.isFinite(swing) && swing > 1e-6) bars.push({ id, label, change, low, high, swing });
  };
  const c = input.contributions;
  const split = (d: number) => ({ ...input, contributions: { ...c, splitSpacex: Math.min(1, Math.max(0, c.splitSpacex + d)) } });
  const monthly = (f: number) => ({ ...input, contributions: { ...c, monthlyGbp: c.monthlyGbp * f } });
  const price = (key: 'TSLA' | 'SPCX' | 'GBPUSD', f: number) => ({ ...input, prices: { ...input.prices, [key]: input.prices[key] * f } });
  const held = (key: Stock, f: number) => ({ ...input, shares: { ...input.shares, [key]: input.shares[key] * f } });

  add('monthly', 'Monthly amount', '±10%', monthly(0.9), monthly(1.1));
  add('split', 'Split to SpaceX', '±10 points', split(-0.1), split(0.1));
  add('fx', 'GBPUSD rate', '±10%', price('GBPUSD', 0.9), price('GBPUSD', 1.1));
  for (const stock of ['TSLA', 'SPCX'] as const) {
    add(`held-${stock}`, `${stock} shares held`, '±10%', held(stock, 0.9), held(stock, 1.1));
    add(`price-${stock}`, `${stock} price today`, '±10%', price(stock, 0.9), price(stock, 1.1));
    const s = input.scenarios[stock];
    const withScenario = (next: Scenario) => ({ ...input, scenarios: { ...input.scenarios, [stock]: next } });
    if (s.kind === 'growth') {
      const key = stock === 'TSLA' ? 'tslaGrowth' : 'spcxGrowth';
      add(`growth-${stock}`, `${stock} growth rate`, '±2 points', withScenario({ ...s, [key]: s[key] - 0.02 }), withScenario({ ...s, [key]: s[key] + 0.02 }));
    } else if (s.kind === 'fairValue') {
      const key = stock === 'TSLA' ? 'teslaBn' : 'spacexBn';
      add(`fair-${stock}`, `${stock} fair value`, '±10%', withScenario({ ...s, [key]: scale(s[key], 0.9) }), withScenario({ ...s, [key]: scale(s[key], 1.1) }));
    } else {
      addDrivers(s, stock, withScenario, add);
    }
  }
  if (input.merger.terms.kind === 'fixed' && view === 'merged') {
    const h = input.merger.terms.spacexShare;
    const deal = (d: number): ProjectionInputs => ({
      ...input,
      merger: { ...input.merger, terms: { kind: 'fixed', spacexShare: Math.min(0.99, Math.max(0.01, h + d)) } },
    });
    add('deal', 'Deal split to SpaceX', '±5 points', deal(-0.05), deal(0.05));
  }
  bars.sort((a, b) => b.swing - a.swing);
  return { base, bars };
}

function addDrivers(
  s: DriverScenario,
  stock: Stock,
  wrap: (s: Scenario) => ProjectionInputs,
  add: (id: string, label: string, change: string, down: ProjectionInputs, up: ProjectionInputs) => void,
) {
  const company = stock === 'TSLA' ? 'tesla' : 'spacex';
  const name = stock === 'TSLA' ? 'Tesla' : 'SpaceX';
  const drivers = [['revenueBn', 'revenue'], ['netMargin', 'net margin'], ['forwardPE', 'P/E']] as const;
  for (const [key, label] of drivers) {
    const f = (x: number) => wrap({ ...s, [company]: { ...s[company], [key]: scale(s[company][key], x) } });
    add(`${key}-${stock}`, `${name} ${label}`, '±10%', f(0.9), f(1.1));
  }
  const diluted = (d: number) =>
    stock === 'TSLA'
      ? wrap({ ...s, tesla: { ...s.tesla, dilution: s.tesla.dilution + d } })
      : wrap({ ...s, spacex: { ...s.spacex, dilutionEarly: s.spacex.dilutionEarly + d, dilutionLate: s.spacex.dilutionLate + d } });
  add(`dilution-${stock}`, `${name} dilution`, '±1 point', diluted(-0.01), diluted(0.01));
  add(`after-${stock}`, `${stock} growth after last anchor`, '±2 points', wrap({ ...s, growthAfter: s.growthAfter - 0.02 }), wrap({ ...s, growthAfter: s.growthAfter + 0.02 }));
}
