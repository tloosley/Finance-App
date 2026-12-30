import type { Projection } from '../engine/index.ts';
import type { AppData } from '../data/schema.ts';
import { activeExtras, DISCLAIMER, scenarioNames, termsName } from './common.tsx';
import { date } from './format.ts';

/** Quotes a cell and stops a spreadsheet treating text as a formula. */
export function cell(x: string | number | null): string {
  if (x === null) return '';
  if (typeof x === 'number') return String(Number(x.toPrecision(12)));
  const safe = /^[=+\-@\t\r]/.test(x) ? `'${x}` : x;
  return /[",\n']/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function projectionCsv(d: AppData, today: string, p: Projection): string {
  const head = ['Year', 'Months from today', 'GBPUSD', 'TSLA shares', 'TSLA price ($)', 'TSLA value ($)', 'TSLA value (£)', 'SPCX shares', 'SPCX price ($)', 'SPCX value ($)', 'SPCX value (£)', 'Total ($)', 'Total (£)', 'Paid in (£)', 'Gain (£)', 'Merged shares', 'Merged price ($)', 'Merged value ($)', 'Merged value (£)', 'Merged gain (£)'];
  const rows = p.rows.map((r) => [
    r.column.year ?? 'Today', r.column.months, r.fx, r.shares.TSLA, r.price.TSLA, r.valueUsd.TSLA, r.valueGbp.TSLA, r.shares.SPCX, r.price.SPCX, r.valueUsd.SPCX, r.valueGbp.SPCX,
    r.totalUsd, r.totalGbp, r.paidInGbp, r.gainGbp, r.merged.shares, r.merged.price, r.merged.valueUsd, r.merged.valueGbp, r.merged.gainGbp,
  ]);
  const extras = activeExtras({ ...d, settings: { ...d.settings, inflation: { ...d.settings.inflation, on: false } } }, today);
  const about = [
    ['Scenario', scenarioNames(d)], ['Mode', d.settings.mode === 'live' ? `Live, from ${date(today)}` : 'Spreadsheet'], ['Merger terms', termsName(d)],
    ['Options', extras.join('; ') || 'None'], ['Note', `${DISCLAIMER} Amounts are not adjusted for inflation.`],
  ];
  return `\uFEFF${[head, ...rows, [], ...about].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
