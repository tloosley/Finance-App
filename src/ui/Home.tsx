import { useMemo, useState } from 'react';
import { flatReturn, gainOf, rowForYear, toTodaysMoney, valueOf } from '../engine/index.ts';
import { Basis, HorizonNote, MoneyControls, ScenarioPickers, StalePrices, ViewSwitch } from './common.tsx';
import { LineChart, type Series } from './Chart.tsx';
import { date, percent, signedPercent } from './format.ts';
import { setFocusYear, useData, useFocusYear, useMoney, useRun, useToday } from './hooks.ts';
import { Button, cx, Icon, Panel } from './kit.tsx';
import { ShareSheet } from './Share.tsx';

export function Home() {
  const d = useData();
  const m = useMoney();
  const { nominal, shown } = useRun();
  const [year] = useFocusYear();
  const [usd, setUsd] = useState(false);
  const [sharing, setSharing] = useState(false);
  const view = d.plan.view;
  const todayDate = useToday();
  const [atStart, setAtStart] = useState(false);
  const row = atStart ? shown.rows[0]! : rowForYear(shown, year);
  const value = valueOf(row, view);
  const gain = gainOf(row, view);
  const today = nominal.rows[0]!;
  const loss = gain < 0;

  const series = useMemo<Series[]>(() => {
    const list: Series[] = [
      { id: 'value', name: view === 'merged' ? 'Value if merged' : 'Value', color: view === 'merged' ? 'var(--s2)' : 'var(--s1)', values: shown.rows.map((r) => valueOf(r, view)), fill: true },
      { id: 'paid', name: 'Paid in', color: 'var(--s0)', values: shown.rows.map((r) => r.paidInGbp), dash: '5 4' },
    ];
    if (d.settings.diversified.on) {
      const flat = flatReturn(nominal, d.settings.diversified.rate);
      const deflate = d.settings.inflation.on ? toTodaysMoney(nominal, d.settings.inflation.rate).rows.map((r, i) => (nominal.rows[i]!.totalGbp ? r.totalGbp / nominal.rows[i]!.totalGbp : 1)) : null;
      list.push({ id: 'flat', name: `Diversified at ${percent(d.settings.diversified.rate)} a year`, color: 'var(--s3)', values: flat.map((v, i) => v * (deflate?.[i] ?? 1)), dash: '1 5' });
    }
    return list;
  }, [shown, nominal, view, d.settings]);

  const paidShare = value > 0 ? Math.min(1, row.paidInGbp / value) : 1;
  return (
    <div className="grid grid-cols-1 gap-4">
      <h1 tabIndex={-1} className="sr-only">Home</h1>
      <Panel className="border-t-0 pt-2">
        <button type="button" onClick={() => setUsd(!usd)} className="flex min-h-11 items-baseline gap-2 text-left">
          <span className="text-muted">Today</span>
          <span className="text-xl font-semibold">{usd ? m.full(today.totalUsd, '$') : m.full(today.totalGbp)}</span>
          <span className="text-sm text-accent">{usd ? 'show £' : 'show $'}</span>
        </button>
        <div aria-live="off">
          <p className="mt-1 text-muted">{atStart ? `Today, ${date(todayDate)}${view === 'merged' ? ', if merged' : ''}` : `By the end of ${year}${d.settings.inflation.on ? ", in today's money" : ''}`}</p>
          <p className="text-[clamp(2.75rem,14vw,4rem)] leading-none font-bold tracking-tight" data-testid="projected">{m.full(value)}</p>
          <div className="mt-4 flex h-2 gap-0.5" aria-hidden="true">
            <span className={cx('rounded-l-full', loss && 'rounded-r-full')} style={{ width: `${paidShare * 100}%`, background: 'var(--s0)' }} />
            {!loss && <span className="flex-1 rounded-r-full" style={{ background: view === 'merged' ? 'var(--s2)' : 'var(--s1)' }} />}
          </div>
          <dl className="mt-2 flex justify-between gap-4">
            <div><dt className="flex items-center gap-1.5 text-sm text-muted"><svg width="18" height="8" aria-hidden="true"><line x2="18" y1="4" y2="4" stroke="var(--s0)" strokeWidth="3" strokeDasharray="5 4" /></svg>Paid in</dt><dd className="text-lg font-semibold">{m.full(row.paidInGbp)}</dd></div>
            <div className="text-right"><dt className="text-sm text-muted">{loss ? 'Loss' : 'Gain'} since today</dt><dd className="text-lg font-semibold">{m.gain(gain)} <span className="font-normal text-muted">({signedPercent(row.paidInGbp ? gain / row.paidInGbp : 0, 0)})</span></dd></div>
          </dl>
        </div>
        <div className="mt-4">
          <LineChart months={shown.rows.map((r) => r.column.months)} years={shown.rows.map((r) => r.column.year)} series={series} focus={year} onFocus={setFocusYear} atStart={atStart} onStart={setAtStart}
            full={m.full} hidden={m.hidden} readout={d.settings.diversified.on}
            summary={`Projected portfolio value from ${m.full(valueOf(shown.rows[0]!, view))} today to ${m.full(valueOf(shown.rows.at(-1)!, view))} at the end of ${shown.rows.at(-1)!.column.year}, against ${m.full(shown.rows.at(-1)!.paidInGbp)} paid in.`} />
        </div>
      </Panel>
      <Basis />
      <HorizonNote />
      <Panel>
        <div className="grid grid-cols-1 gap-4">
          <ViewSwitch />
          <ScenarioPickers />
          <MoneyControls />
          <a href="#/more/contributions" className="inline-flex min-h-11 items-center font-medium text-accent">Lump sums, pauses and yearly increases <Icon name="next" size={18} /></a>
        </div>
      </Panel>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-0">
        <StalePrices />
        <Button onClick={() => setSharing(true)}><Icon name="share" size={20} />Share image</Button>
      </div>
      {sharing && <ShareSheet onClose={() => setSharing(false)} />}
    </div>
  );
}
