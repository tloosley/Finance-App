import { useMemo, useState } from 'react';
import { realityCheck, type Row, type Stock } from '../engine/index.ts';
import { Basis, HorizonNote, ViewSwitch } from './common.tsx';
import { DataTable } from './Chart.tsx';
import { gainPercent, number, price, signedPercent, trillions } from './format.ts';
import { setFocusYear, useData, useFocusYear, useMoney, useRun, useToday } from './hooks.ts';
import { Button, cx, Detail, download, Icon, Segmented, toast } from './kit.tsx';
import { Page } from './common.tsx';
import { projectionCsv } from './csv.ts';
import { PriceButton, PriceSheet, type PriceOf } from './PriceStory.tsx';

export function Projections() {
  const d = useData();
  const today = useToday();
  const m = useMoney();
  const { nominal, shown, input } = useRun();
  const [layout, setLayout] = useState<'cards' | 'table'>('cards');
  const view = d.plan.view;
  const merged = view === 'merged';
  const [focus] = useFocusYear();

  const table = useMemo(() => {
    const head = merged
      ? ['Year', 'Merged shares', 'Merged price', 'Value ($)', 'Value (£)', 'Paid in', 'Gain']
      : ['Year', 'TSLA shares', 'TSLA price', 'TSLA (£)', 'SPCX shares', 'SPCX price', 'SPCX (£)', 'Total ($)', 'Total (£)', 'Paid in', 'Gain'];
    const rows = shown.rows.map((r) => {
      const y = r.column.year === null ? 'Today' : String(r.column.year);
      return merged
        ? [y, r.merged.shares === null ? '–' : m.qty(number(r.merged.shares, 2, 2)), r.merged.price === null ? '–' : price(r.merged.price), m.full(r.merged.valueUsd, '$'), m.full(r.merged.valueGbp), m.full(r.paidInGbp), m.gain(r.merged.gainGbp)]
        : [y, m.qty(number(r.shares.TSLA, 2, 2)), price(r.price.TSLA), m.full(r.valueGbp.TSLA), m.qty(number(r.shares.SPCX, 2, 2)), price(r.price.SPCX), m.full(r.valueGbp.SPCX), m.full(r.totalUsd, '$'), m.full(r.totalGbp), m.full(r.paidInGbp), m.gain(r.gainGbp)];
    });
    return { head, rows };
  }, [shown, merged, m]);

  return (
    <Page title="Projections" action={<Button onClick={() => { download(`projection-${today}.csv`, projectionCsv(d, today, nominal), 'text/csv;charset=utf-8'); toast(d.settings.hideBalances ? 'CSV saved. It shows your balances in full.' : 'CSV saved'); }}>Export CSV</Button>}>
      <div className="grid grid-cols-1 gap-3 px-4 sm:grid-cols-2 sm:px-0">
        <ViewSwitch />
        <Segmented label="Layout" value={layout} onChange={setLayout} options={[{ value: 'cards', label: 'Years' }, { value: 'table', label: 'Table' }]} />
      </div>
      <HorizonNote />
      {layout === 'cards' ? (
        <ol className="border-y border-line bg-surface sm:rounded-xl sm:border">
          {shown.rows.map((r) => <YearCard key={r.column.year ?? 'now'} row={r} first={shown.rows[0]!} merged={merged} open={r.column.year === focus} />)}
        </ol>
      ) : (
        <div className="border-y border-line bg-surface px-4 sm:rounded-xl sm:border">
          <DataTable head={table.head} rows={table.rows} caption={`Every projected year, ${merged ? 'merged company' : 'two separate stocks'}`} marked={shown.rows.findIndex((r) => r.column.year === focus)} />
        </div>
      )}
      <Basis />
      {input.futureFx && <p className="px-4 text-sm text-muted sm:px-0">Dollar values are converted at each year's assumed exchange rate.</p>}
    </Page>
  );
}

/** Opening a year closes the one above it, so scroll to keep the tapped heading under the finger. */
function holdStill(el: HTMLElement) {
  const top = el.getBoundingClientRect().top;
  const fix = () => window.scrollBy({ top: el.getBoundingClientRect().top - top, behavior: 'instant' });
  requestAnimationFrame(() => { fix(); requestAnimationFrame(fix); });
}

function YearCard({ row, first, merged, open }: { row: Row; first: Row; merged: boolean; open: boolean }) {
  const m = useMoney();
  const value = merged ? row.merged.valueGbp : row.totalGbp;
  const gain = merged ? row.merged.gainGbp : row.gainGbp;
  const year = row.column.year;
  const months = row.column.months;
  const checks = (['TSLA', 'SPCX'] as Stock[]).map((s) => realityCheck(row.price[s], row.companySharesBn[s], first.price[s], months));
  const extreme = year !== null && checks.some((c) => c.warnings.length > 0);
  const [asking, setAsking] = useState<PriceOf | null>(null);
  const shareOf = (of: PriceOf, value: number) => (year === null ? price(value) : <PriceButton value={value} label={`How ${of === 'merged' ? 'the merged price' : of} gets there by ${year}`} onClick={() => setAsking(of)} />);
  const caps = checks[0]!.marketCapTn + checks[1]!.marketCapTn;
  return (
    <li className="border-b border-line last:border-0">
      <details open={open} onToggle={(e) => { if (e.currentTarget.open && year && !open) setFocusYear(year); }} name="year">
        <summary onClick={(e) => holdStill(e.currentTarget)} className="grid min-h-16 grid-cols-[auto_1fr_1.5rem] items-center gap-2 px-4 py-2.5">
          <span className="min-w-14 font-semibold">{year ?? 'Today'}</span>
          <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2"><span className="text-lg font-semibold">{m.full(value)}{extreme && <span className="ml-1.5 inline-block align-middle text-warn-ink"><Icon name="warn" size={18} /><span className="sr-only">Extreme assumptions</span></span>}</span>
          <span className="text-right text-sm text-muted">{year ? m.gain(gain) : ''}</span></span>
          <Icon name="chevron" size={20} className="chevron text-muted" />
        </summary>
        <div className="grid grid-cols-1 gap-4 px-4 pb-4">
          {merged && row.merged.active ? (
            <div>
              <h2 className="font-semibold">Merged company</h2>
              <dl>
                <Detail label="Shares you hold">{m.qty(number(row.merged.shares!, 4))}</Detail>
                <Detail label="Share price">{shareOf('merged', row.merged.price!)}</Detail>
                <Detail label="Implied company value">{trillions(caps)}</Detail>
              </dl>
              <Checks rows={[['Tesla part', checks[0]!], ['SpaceX part', checks[1]!]]} show={extreme} />
            </div>
          ) : (
            <>
              {merged && <p className="text-sm text-muted">Before the merger, you still hold both stocks.</p>}
              {(['TSLA', 'SPCX'] as Stock[]).map((s, i) => (
                <div key={s}>
                  <h2 className="font-semibold">{s}</h2>
                  <dl>
                    <Detail label="Shares you hold">{m.qty(number(row.shares[s], 4))}</Detail>
                    <Detail label="Share price">{shareOf(s, row.price[s])}</Detail>
                    <Detail label="Implied company value">{trillions(checks[i]!.marketCapTn)}</Detail>
                    {checks[i]!.annualGrowth !== null && <Detail label="Price growth from today">{signedPercent(checks[i]!.annualGrowth!)} a year</Detail>}
                    <Detail label="Your holding">{m.full(row.valueGbp[s])} <span className="text-muted">({m.full(row.valueUsd[s], '$')})</span></Detail>
                  </dl>
                  <Checks rows={[['', checks[i]!]]} show={extreme} />
                </div>
              ))}
            </>
          )}
          <dl className="border-t border-line pt-2">
            <Detail label="Total value" strong>{m.full(value)}</Detail>
            <Detail label="In dollars">{m.full(merged ? row.merged.valueUsd : row.totalUsd, '$')}</Detail>
            <Detail label="Paid in">{m.full(row.paidInGbp)}</Detail>
            <Detail label="Gain since today">{m.gain(gain)} {row.paidInGbp > 0 && <span className="text-muted">({gainPercent(gain, row.paidInGbp)})</span>}</Detail>
          </dl>
        </div>
      </details>
      {asking && <PriceSheet row={row} of={asking} onClose={() => setAsking(null)} />}
    </li>
  );
}

function Checks({ rows, show }: { rows: [string, ReturnType<typeof realityCheck>][]; show: boolean }) {
  if (!show) return null;
  const lines = rows.flatMap(([who, c]) => c.warnings.map((w) => (who ? `${who}: ${w}` : w)));
  return lines.length === 0 ? null : (
    <ul className={cx('mt-1 grid gap-1 rounded-lg bg-warn-bg px-3 py-2 text-sm text-warn-ink')}>
      {lines.map((l) => <li key={l} className="flex gap-2"><Icon name="warn" size={18} />{l}</li>)}
    </ul>
  );
}
