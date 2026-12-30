import { useState } from 'react';
import { geometricPath, monthsToYearEnd, rowForYear, valueOf } from '../engine/index.ts';
import { TAX_DEFAULTS } from '../data/defaults.ts';
import { investEstimate } from '../data/investTax.ts';
import { daysBetween } from '../data/prices.ts';
import type { Account, Purchase } from '../data/schema.ts';
import { costBasis, heldShares, priceOf, sharesIn, timelineOf } from '../data/select.ts';
import { update } from '../data/store.ts';
import { Basis, Page, scenarioNames } from './common.tsx';
import { YearSelect } from './Analysis.tsx';
import { LineChart } from './Chart.tsx';
import { date, number, percent, price, signedPercent } from './format.ts';
import { newId, setFocusYear, setSettings, useData, useFocusYear, useMoney, useRun, useToday } from './hooks.ts';
import { Button, Detail, Note, NumberField, Panel, Segmented, SelectField, Sheet, SliderField, TextField, toast, Toggle } from './kit.tsx';
import { ACCOUNTS, BACK } from './More.tsx';

export function Purchases() {
  const d = useData();
  const m = useMoney();
  const [editing, setEditing] = useState<Purchase | 'new' | null>(null);
  const list = [...d.purchases].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <Page title="Purchases" back={BACK} action={<Button kind="main" onClick={() => setEditing('new')}>Log purchase</Button>}>
      <Panel title="Actual gain">
        <p className="mb-3 text-sm text-muted">Today's value against what you really paid, for the purchases logged here. The "gain" on other screens only measures change from today.</p>
        {(['TSLA', 'SPCX'] as const).map((stock) => {
          const c = costBasis(d, stock);
          const held = heldShares(d, stock);
          if (c.shares === 0) return <dl key={stock}><Detail label={stock}>No purchases logged</Detail></dl>;
          return (
            <div key={stock} className="border-t border-line py-2 first-of-type:border-0">
              <h3 className="font-semibold">{stock}</h3>
              <dl>
                <Detail label="Actual gain" strong>{m.gain(c.gainGbp)} ({signedPercent(c.gainGbp / c.costGbp)})</Detail>
                <Detail label="Cost">{m.full(c.costGbp)}</Detail>
                <Detail label="Worth today">{m.full(c.valueGbp)}</Detail>
                <Detail label="Average cost per share">{price(c.costGbp / c.shares, '£')}</Detail>
              </dl>
              {c.shares < held - 1e-6 && <Note>Covers {m.qty(number(c.shares))} of your {m.qty(number(held))} shares. Log older purchases as already held to fill the gap.</Note>}
              {c.shares > held + 1e-6 && <Note kind="warn">You have logged more shares than you hold. Check your holdings.</Note>}
            </div>
          );
        })}
      </Panel>
      <Panel title="Log">
        {list.length === 0 && <p className="text-muted">Nothing logged yet. Log a purchase and it is added to your holdings.</p>}
        <ul className="divide-y divide-line">
          {list.map((p) => (
            <li key={p.id}>
              <button type="button" className="flex min-h-14 w-full items-center justify-between gap-3 py-2.5 text-left" onClick={() => setEditing(p)}>
                <span><span className="font-medium">{m.qty(number(p.shares))} {p.stock}</span><span className="block text-sm text-muted">{date(p.date)}, {ACCOUNTS.find((a) => a.value === p.account)!.label}{p.alreadyHeld ? ', already held' : ''}</span></span>
                <span className="text-right">{m.full((p.shares * p.priceUsd) / p.fx)}<span className="block text-sm text-muted">at {price(p.priceUsd)}</span></span>
              </button>
            </li>
          ))}
        </ul>
      </Panel>
      {editing && <PurchaseSheet start={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Page>
  );
}

function PurchaseSheet({ start, onClose }: { start: Purchase | null; onClose: () => void }) {
  const d = useData();
  const today = useToday();
  const [p, setP] = useState<Purchase>(() => start ?? { id: newId(), date: today, stock: 'TSLA', shares: 0, priceUsd: priceOf(d, 'TSLA'), fx: priceOf(d, 'GBPUSD'), account: 'isa', alreadyHeld: false });
  const m = useMoney();
  // A price or rate that was typed in stays when the stock is switched.
  const [typed, setTyped] = useState(start !== null);
  const set = (x: Partial<Purchase>) => setP((old) => ({ ...old, ...x }));
  const goodDate = /^\d{4}-\d{2}-\d{2}$/.test(p.date) && p.date <= today;
  const ok = goodDate && p.shares > 0;
  const save = () => {
    update((x) => ({ ...x, purchases: start ? x.purchases.map((q) => (q.id === p.id ? p : q)) : [...x.purchases, p] }), 'Purchase');
    toast(start ? 'Purchase saved' : 'Purchase logged', true);
    onClose();
  };
  return (
    <Sheet title={start ? 'Edit purchase' : 'Log purchase'} onClose={onClose}>
      <form className="grid grid-cols-1 gap-4" onSubmit={(e) => { e.preventDefault(); if (ok) save(); }}>
        <Segmented label="Stock" value={p.stock} onChange={(stock) => set({ stock, ...(typed ? {} : { priceUsd: priceOf(d, stock) }) })} options={[{ value: 'TSLA', label: 'TSLA' }, { value: 'SPCX', label: 'SPCX' }]} />
        <TextField type="date" label="Date" max={today} value={p.date} onChange={(v) => set({ date: v })} hint={goodDate ? undefined : 'Choose today or an earlier date.'} />
        <NumberField label="Shares" masked={m.hidden} value={p.shares} onChange={(shares) => set({ shares })} />
        <div className="grid grid-cols-2 gap-3">
          <NumberField label="Price per share" prefix="$" min={0.0001} max={1e6} value={p.priceUsd} onChange={(priceUsd) => { setTyped(true); set({ priceUsd }); }} />
          <NumberField label="GBPUSD rate" min={0.1} max={10} value={p.fx} onChange={(fx) => set({ fx })} />
        </div>
        <SelectField label="Account" value={p.account} onChange={(account: Account) => set({ account })} options={ACCOUNTS} />
        <Toggle label="Already in my holdings" hint="On records the cost without adding shares" on={p.alreadyHeld} onChange={(alreadyHeld) => set({ alreadyHeld })} />
        <p>Cost: <strong>{m.hidden ? m.full(0) : `£${number((p.shares * p.priceUsd) / p.fx, 2, 2)}`}</strong></p>
        <Button kind="main" type="submit" disabled={!ok}>{start ? 'Save purchase' : 'Log purchase'}</Button>
        {start && <Button kind="danger" onClick={() => { update((x) => ({ ...x, purchases: x.purchases.filter((q) => q.id !== p.id) }), 'Delete purchase'); toast('Purchase deleted', true); onClose(); }}>Delete purchase</Button>}
      </form>
    </Sheet>
  );
}

export function Snapshots() {
  const d = useData();
  const today = useToday();
  const m = useMoney();
  const { nominal } = useRun();
  const [focus, , , last] = useFocusYear();
  const list = [...d.snapshots].sort((a, b) => a.date.localeCompare(b.date));
  const base = list[0];
  const now = nominal.rows[0]!;
  const save = () => {
    const snap = {
      id: newId(), date: today, valueGbp: now.totalGbp,
      weights: { TSLA: now.totalGbp ? now.valueGbp.TSLA / now.totalGbp : 0, SPCX: now.totalGbp ? now.valueGbp.SPCX / now.totalGbp : 0 },
      projection: nominal.rows.slice(1).map((r) => ({ year: r.column.year!, valueGbp: valueOf(r, 'separate') })),
      planName: scenarioNames(d),
    };
    update((x) => ({ ...x, snapshots: [...x.snapshots.filter((s) => s.date !== today), snap] }), 'Snapshot');
    toast('Snapshot saved', true);
  };
  // Months from today, using days so that points within a month stay apart.
  const offset = (iso: string) => -daysBetween(iso, today) / 30.4375;
  const t = timelineOf(d, today);
  const live = { mode: 'live' as const, today, horizon: d.settings.horizon };
  const path = base ? [{ month: offset(base.date), value: base.valueGbp }, ...base.projection.filter((p) => p.year <= last).map((p) => ({ month: monthsToYearEnd(t.mode === 'live' ? t : live, p.year), value: p.valueGbp }))].filter((p, i) => i === 0 || p.month > offset(base.date)) : [];
  const expected = (iso: string) => (path.length > 1 && path.every((p) => p.value > 0) ? geometricPath(path, offset(iso)) : null);
  const years = base ? [null, ...base.projection.filter((p) => p.year <= last).map((p) => p.year)].slice(0, path.length) : [];
  const shownYear = years.includes(focus) ? focus : (years[1] ?? focus);
  return (
    <Page title="Snapshots" back={BACK} action={<Button kind="main" onClick={save}>{list.some((s) => s.date === today) ? 'Update today' : 'Save today'}</Button>}>
      {!base ? (
        <Panel><p>A snapshot records your value today and what your plan projects from here. Save one now and again to see how the projection holds up.</p></Panel>
      ) : (
        <>
          <Panel title="Actual against projected">
            {path.length > 1 && (
              <LineChart months={path.map((p) => p.month)} years={years} focus={shownYear} onFocus={setFocusYear} start={{ date: base.date, name: date(base.date) }} full={m.full} hidden={m.hidden}
                series={[
                  { id: 'p', name: `Projected on ${date(base.date)}`, color: 'var(--s0)', dash: '6 4', values: path.map((p) => p.value) },
                  { id: 'a', name: 'Actual', color: 'var(--s1)', values: path.map(() => null), points: list.map((s) => ({ month: offset(s.date), value: s.valueGbp })) },
                ]}
                summary={`${list.length} actual values since ${date(base.date)}. Latest: ${m.full(list.at(-1)!.valueGbp)} on ${date(list.at(-1)!.date)}.`} />
            )}
            <Note>The projection is the one made with your first snapshot, using {base.planName}. It includes the contributions planned then.</Note>
          </Panel>
          <Panel title="History">
            <ul className="divide-y divide-line">
              {[...list].reverse().map((s) => {
                const e = expected(s.date);
                return (
                  <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                    <span><span className="font-medium">{date(s.date)}</span><span className="block text-sm text-muted">TSLA {percent(s.weights.TSLA, 0)}, SPCX {percent(s.weights.SPCX, 0)}{e !== null && s !== base ? `. ${signedPercent(s.valueGbp / e - 1)} against projection` : ''}</span></span>
                    <span className="flex items-center gap-1">{m.full(s.valueGbp)}<Button kind="quiet" aria-label={`Delete ${date(s.date)}`} onClick={() => { update((x) => ({ ...x, snapshots: x.snapshots.filter((q) => q.id !== s.id) }), 'Delete snapshot'); toast('Snapshot deleted', true); }}>Delete</Button></span>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </>
      )}
    </Page>
  );
}

export function Tax() {
  const d = useData();
  const m = useMoney();
  const { nominal } = useRun();
  const [year] = useFocusYear();
  const t = d.settings.tax;
  const set = (x: Partial<typeof t>, k: string) => setSettings({ tax: { ...t, ...x } }, 'Tax settings', k);
  const e = investEstimate(d, nominal, year);
  const none = (['TSLA', 'SPCX'] as const).every((s) => sharesIn(d, s, 'unassigned') === 0);
  return (
    <Page title="Tax estimate" back={BACK}>
      <Panel>
        <Toggle label="Estimate capital gains tax" hint="On the Invest account only. An ISA is tax-free." on={t.on} onChange={(on) => set({ on }, 'on')} />
        {t.on && (
          <div className="mt-3 grid grid-cols-1 gap-4">
            <SliderField label="Contributions going to Invest" suffix="%" scale={100} digits={2} min={0} max={1} step={0.05} value={t.investShare} onChange={(investShare) => set({ investShare }, 'is')} ends={['All to ISA', 'All to Invest']} />
            <YearSelect label="Sell everything at the" />
          </div>
        )}
      </Panel>
      {t.on && (
        <>
          <Panel title={`Selling the Invest part at the end of ${year}`}>
            <p className="text-3xl font-bold">{m.full(e.taxGbp)} tax</p>
            <dl className="mt-3">
              <Detail label="Invest value">{m.full(e.valueGbp)}</Detail>
              <Detail label="Cost">{m.full(e.costGbp)}</Detail>
              <Detail label="Gain">{m.gain(e.gainGbp)}</Detail>
              <Detail label="Taxable after allowance">{m.full(e.taxableGbp)}</Detail>
              <Detail label="Whole portfolio after tax" strong>{m.full(rowForYear(nominal, year).totalGbp - e.taxGbp)}</Detail>
            </dl>
            <div className="mt-3 grid grid-cols-1 gap-2">
              {e.assumedShares > 1e-6 && <Note kind="warn">The real cost of {m.qty(number(e.assumedShares))} Invest shares is not logged, so today's value stands in for it. If they cost less, the tax is higher.</Note>}
              {!none && <Note kind="warn">Some shares have no account set and are left out. <a className="underline" href="#/more/holdings">Set accounts in Holdings.</a></Note>}
              <Note>A rough guide for the two-stock view, if everything were sold in one tax year. It ignores other gains, losses and selling in stages.</Note>
            </div>
          </Panel>
          <Panel title="Rates and allowance">
            <div className="grid grid-cols-1 gap-4">
              <NumberField label="Tax-free allowance" prefix="£" value={t.allowanceGbp} onChange={(allowanceGbp) => set({ allowanceGbp }, 'al')} />
              <NumberField label="Basic rate" suffix="%" scale={100} digits={3} max={1} value={t.basicRate} onChange={(basicRate) => set({ basicRate }, 'br')} />
              <NumberField label="Higher rate" suffix="%" scale={100} digits={3} max={1} value={t.higherRate} onChange={(higherRate) => set({ higherRate }, 'hr')} />
              <NumberField label="Gain taxed at the basic rate" prefix="£" value={t.basicBandLeftGbp} onChange={(basicBandLeftGbp) => set({ basicBandLeftGbp }, 'bb')} hint="Your unused basic-rate band. £0 taxes the whole gain at the higher rate." />
              <TaxSource />
              <Button onClick={() => { set({ ...TAX_DEFAULTS, on: true, investShare: t.investShare }, 'reset'); toast('Rates reset', true); }}>Reset rates</Button>
            </div>
          </Panel>
        </>
      )}
      <Basis view="separate" />
    </Page>
  );
}

const TaxSource = () => <Note>Starting figures are for the 2026 to 2027 tax year, taken from published guides on 29 Dec 2026. They have not been checked against GOV.UK, so confirm them at gov.uk/capital-gains-tax before relying on this.</Note>;
