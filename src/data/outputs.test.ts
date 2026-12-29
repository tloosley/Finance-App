import { describe, expect, it } from 'vitest';
import { project } from '../engine/index.ts';
import { cell, projectionCsv } from '../ui/csv.ts';
import { demoData } from './defaults.ts';
import { investEstimate } from './investTax.ts';
import { toInputs } from './select.ts';

const today = '2026-12-29';
const base = () => {
  const d = demoData();
  d.holdings.TSLA = { isa: 6, invest: 4, unassigned: 0 };
  d.holdings.SPCX = { isa: 20, invest: 0, unassigned: 0 };
  return d;
};

describe('tax on the Invest account', () => {
  it('ignores the ISA, and uses the logged cost where there is one', () => {
    const d = base();
    // 2 of the 4 Invest shares were logged at $130 and 1.3, so they cost £200. The rest use today's £ value.
    d.purchases = [{ id: 'a', date: '2026-01-05', stock: 'TSLA', shares: 2, priceUsd: 130, fx: 1.3, account: 'invest', alreadyHeld: true }];
    const p = project(toInputs(d, today));
    const row = p.rows.find((r) => r.column.year === 2036)!;
    const e = investEstimate(d, p, 2036);
    expect(e.valueGbp).toBeCloseTo((4 * row.price.TSLA) / row.fx, 8);
    expect(e.costGbp).toBeCloseTo(200 + (2 * p.rows[0]!.price.TSLA) / p.rows[0]!.fx, 8);
    expect(e.assumedShares).toBe(2);
  });

  it('adds the share of contributions that goes to Invest', () => {
    const d = base();
    const p = project(toInputs(d, today));
    const none = investEstimate(d, p, 2036);
    d.settings.tax.investShare = 1;
    const all = investEstimate(d, p, 2036);
    const paid = p.rows.find((r) => r.column.year === 2036)!.paidInGbp - p.rows[0]!.paidInGbp;
    expect(all.costGbp - none.costGbp).toBeCloseTo(paid, 6);
    expect(all.valueGbp).toBeGreaterThan(none.valueGbp);
  });
});

describe('CSV', () => {
  it('quotes text, and never lets it run as a formula', () => {
    expect(cell('a,b')).toBe('"a,b"');
    expect(cell('say "hi"')).toBe('"say ""hi"""');
    expect(cell('=1+1')).toBe(`"'=1+1"`);
    expect(cell(-5)).toBe('-5');
    expect(cell(null)).toBe('');
  });

  it('has a row for each year and names the scenario and mode', () => {
    const d = base();
    const p = project(toInputs(d, today));
    const lines = projectionCsv(d, today, p).slice(1).split('\r\n');
    expect(lines[0]!.split(',')).toHaveLength(lines[1]!.split(',').length);
    expect(lines.filter((l) => /^(Today|20\d\d),/.test(l))).toHaveLength(p.rows.length);
    expect(lines.join('\n')).toMatch(/Mode,"?Live, from 29 Dec 2026/);
    expect(lines.join('\n')).toContain('not a forecast');
  });
});
