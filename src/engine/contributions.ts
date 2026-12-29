import { monthsBetween, parseYearMonth, startMonth, type YearMonth } from './time.ts';
import type { Column, Contributions, TimelineInput } from './types.ts';

const within = (m: YearMonth, from: YearMonth, to: YearMonth) => monthsBetween(from, m) >= 0 && monthsBetween(m, to) >= 0;

/** £ paid in during the period that ends at each column. */
export function contributionsByPeriod(c: Contributions, t: TimelineInput, columns: readonly Column[]): number[] {
  const start = startMonth(t);
  const pause = c.pause ? { from: parseYearMonth(c.pause.from), to: parseYearMonth(c.pause.to) } : null;
  const stop = c.stopAfter ? parseYearMonth(c.stopAfter) : null;
  let previous = 0;
  return columns.map((column, i) => {
    if (i === 0) return 0;
    const monthly = c.monthlyGbp * (1 + (c.annualIncrease ?? 0)) ** (i - 1);
    let active = column.periodMonths;
    if (pause || stop) {
      active = 0;
      for (let k = previous + 1; k <= column.months; k++) {
        const index = start.month - 1 + k;
        const month = { year: start.year + Math.floor(index / 12), month: (index % 12) + 1 };
        const paused = pause !== null && within(month, pause.from, pause.to);
        const stopped = stop !== null && monthsBetween(stop, month) > 0;
        if (!paused && !stopped) active++;
      }
    }
    let lumps = 0;
    for (const lump of c.lumpSums ?? []) {
      const k = monthsBetween(start, parseYearMonth(lump.month));
      if (k > previous && k <= column.months) lumps += lump.amountGbp;
    }
    previous = column.months;
    return active * monthly + lumps;
  });
}
