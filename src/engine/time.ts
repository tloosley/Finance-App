import type { Column, TimelineInput } from './types.ts';

export const SPREADSHEET_BASE_YEAR = 2026;
export const MAX_HORIZON = 2046;

export interface YearMonth {
  year: number;
  month: number;
}

export function parseYearMonth(text: string): YearMonth {
  const match = /^(\d{4})-(\d{2})/.exec(text);
  if (!match) throw new Error(`Not a date: ${text}`);
  return { year: Number(match[1]), month: Number(match[2]) };
}

/** Whole months from one calendar month to another. */
export const monthsBetween = (from: YearMonth, to: YearMonth): number =>
  (to.year - from.year) * 12 + (to.month - from.month);

/** The calendar month that "today" stands for. */
export function startMonth(t: TimelineInput): YearMonth {
  return t.mode === 'live'
    ? parseYearMonth(t.today)
    : { year: SPREADSHEET_BASE_YEAR, month: 12 - t.monthsRemaining };
}

/** Months from today to the end of a year; zero or less means it has passed. */
export function monthsToYearEnd(t: TimelineInput, year: number): number {
  const start = startMonth(t);
  return (year - start.year) * 12 + (12 - start.month);
}

export function firstYear(t: TimelineInput): number {
  const { year, month } = startMonth(t);
  return t.mode === 'live' && month === 12 ? year + 1 : year;
}

export function buildColumns(t: TimelineInput): Column[] {
  const first = firstYear(t);
  const columns: Column[] = [{ year: null, months: 0, periodMonths: 0 }];
  let previous = 0;
  for (let year = first; year <= Math.max(first, t.horizon); year++) {
    const months = monthsToYearEnd(t, year);
    columns.push({ year, months, periodMonths: months - previous });
    previous = months;
  }
  return columns;
}
