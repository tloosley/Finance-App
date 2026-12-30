import { contributionsByPeriod } from './contributions.ts';
import { geometricPath } from './interpolate.ts';
import { stockPath } from './scenarios.ts';
import { buildColumns, monthsToYearEnd } from './time.ts';
import type { MergerResult, Projection, ProjectionInputs, Row } from './types.ts';

const average = (a: number, b: number) => (a + b) / 2;

/** The whole model: a pure function of its inputs, with no rounding. */
export function project(input: ProjectionInputs): Projection {
  const { timeline, prices, company, contributions, merger } = input;
  const columns = buildColumns(timeline);
  const tsla = stockPath(input.scenarios.TSLA, 'TSLA', timeline, prices.TSLA, company, input.catchUp);
  const spcx = stockPath(input.scenarios.SPCX, 'SPCX', timeline, prices.SPCX, company, input.catchUp);
  const paid = contributionsByPeriod(contributions, timeline, columns);

  const future = input.futureFx;
  const fxMonths = future ? Math.max(1, monthsToYearEnd(timeline, future.byYear)) : 0;
  const fxAt = (month: number) =>
    future
      ? geometricPath([{ month: 0, value: prices.GBPUSD }, { month: fxMonths, value: future.rate }], month, 0)
      : prices.GBPUSD;

  const pt = columns.map((c) => tsla.price(c.months));
  const ps = columns.map((c) => spcx.price(c.months));
  const nt = columns.map((c) => tsla.sharesBn(c.months));
  const ns = columns.map((c) => spcx.sharesBn(c.months));
  const fx = columns.map((c) => fxAt(c.months));

  // Completion is today unless a later year-end is chosen. A year that has passed counts as today;
  // one after the last projected year never completes here, though its terms can still be worked out.
  const last = columns.length - 1;
  const late = merger.year != null && merger.year > (columns[last]!.year ?? 0);
  const k = late ? last : Math.max(0, merger.year ? columns.findIndex((c) => c.year === merger.year) : 0);
  const capT = pt[k]! * nt[k]!;
  const capS = ps[k]! * ns[k]!;
  const h = merger.terms.kind === 'fixed' ? merger.terms.spacexShare : capS / (capS + capT);
  const perTSLA = ((1 - h) * merger.mergedSharesBn) / nt[k]!;
  const perSPCX = (h * merger.mergedSharesBn) / ns[k]!;
  const mergedPrice = columns.map((_, i) => (ps[i]! * ns[i]! + pt[i]! * nt[i]!) / (perSPCX * ns[i]! + perTSLA * nt[i]!));

  let qt = input.shares.TSLA;
  let qs = input.shares.SPCX;
  let qm = 0;
  let paidIn = (qt * pt[0]! + qs * ps[0]!) / fx[0]!;
  const rows: Row[] = [];

  columns.forEach((column, i) => {
    if (i > 0) {
      const usd = paid[i]! * average(fx[i - 1]!, fx[i]!);
      qt += (usd * (1 - contributions.splitSpacex)) / average(pt[i - 1]!, pt[i]!);
      qs += (usd * contributions.splitSpacex) / average(ps[i - 1]!, ps[i]!);
      if (i > k) qm += usd / average(mergedPrice[i - 1]!, mergedPrice[i]!);
      paidIn += paid[i]!;
    }
    if (i === k && !late) qm = qt * perTSLA + qs * perSPCX;

    const usdT = qt * pt[i]!;
    const usdS = qs * ps[i]!;
    const totalUsd = usdT + usdS;
    const active = i >= k && !late;
    const mergedUsd = active ? qm * mergedPrice[i]! : totalUsd;
    const rate = fx[i]!;
    rows.push({
      column,
      fx: rate,
      contributedGbp: paid[i]!,
      price: { TSLA: pt[i]!, SPCX: ps[i]! },
      companySharesBn: { TSLA: nt[i]!, SPCX: ns[i]! },
      shares: { TSLA: qt, SPCX: qs },
      valueUsd: { TSLA: usdT, SPCX: usdS },
      valueGbp: { TSLA: usdT / rate, SPCX: usdS / rate },
      totalUsd,
      totalGbp: totalUsd / rate,
      paidInGbp: paidIn,
      gainGbp: totalUsd / rate - paidIn,
      merged: {
        active,
        price: active ? mergedPrice[i]! : null,
        shares: active ? qm : null,
        valueUsd: mergedUsd,
        valueGbp: mergedUsd / rate,
        gainGbp: mergedUsd / rate - paidIn,
      },
    });
  });

  const done = rows[k]!;
  const result: MergerResult = {
    spacexShare: h,
    perTSLA,
    perSPCX,
    completionIndex: late ? null : k,
    separateValueGbp: done.totalGbp,
    mergedValueGbp: done.merged.valueGbp,
    dayOneGbp: done.merged.valueGbp - done.totalGbp,
  };
  return { rows, merger: result };
}
