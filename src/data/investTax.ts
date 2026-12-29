import { capitalGainsTax, rowForYear, type Projection, type TaxEstimate } from '../engine/index.ts';
import type { AppData } from './schema.ts';
import { costBasis, sharesIn } from './select.ts';

export interface InvestEstimate extends TaxEstimate {
  valueGbp: number;
  costGbp: number;
  /** Shares whose real cost is not logged, so today's value stands in for it. */
  assumedShares: number;
}

/** Estimates tax on the Invest part if all of it were sold at the end of a year. The ISA part is not taxed. */
export function investEstimate(d: AppData, p: Projection, year: number): InvestEstimate {
  const row = rowForYear(p, year);
  const start = p.rows[0]!;
  const part = d.settings.tax.investShare;
  const contributed = row.paidInGbp - start.paidInGbp;
  let valueGbp = 0;
  let costGbp = contributed * part;
  let assumedShares = 0;
  for (const stock of ['TSLA', 'SPCX'] as const) {
    const held = sharesIn(d, stock, 'invest');
    const logged = costBasis(d, stock, 'invest');
    const known = Math.min(held, logged.shares);
    const bought = (row.shares[stock] - start.shares[stock]) * part;
    valueGbp += ((held + bought) * row.price[stock]) / row.fx;
    costGbp += (logged.shares > 0 ? (logged.costGbp * known) / logged.shares : 0) + ((held - known) * start.price[stock]) / start.fx;
    assumedShares += held - known;
  }
  return { valueGbp, costGbp, assumedShares, ...capitalGainsTax(valueGbp, costGbp, d.settings.tax) };
}
