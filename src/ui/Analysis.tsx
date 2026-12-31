import { useDeferredValue, useMemo, useState } from 'react';
import { blend, breakEven, flatReturn, mergedBreakEven, monthlyNeeded, rowForYear, sensitivity, valueOf, yearReaching, type Row } from '../engine/index.ts';
import type { AppData } from '../data/schema.ts';
import { isSelectable } from '../data/select.ts';
import { Basis, mergerTiming, Page, ViewSwitch } from './common.tsx';
import { LineChart } from './Chart.tsx';
import { number, percent, price, signedPercent } from './format.ts';
import { setFocusYear, setPlan, setSettings, useData, useFocusYear, useMoney, useRun, useToday } from './hooks.ts';
import { cx, Detail, Note, NumberField, Panel, Segmented, SelectField, SliderField, Toggle } from './kit.tsx';

const BACK: [string, string] = ['#/compare', 'Compare'];
const deflator = (d: AppData, r: Row) => (d.settings.inflation.on ? (1 + d.settings.inflation.rate) ** (-r.column.months / 12) : 1);

export function YearSelect({ label = 'Year' }: { label?: string }) {
  const [year, set, first, last] = useFocusYear();
  return <SelectField label={label} value={String(year)} onChange={(y) => set(Number(y))} options={Array.from({ length: last - first + 1 }, (_, i) => ({ value: String(first + i), label: `End of ${first + i}` }))} />;
}

export function Goal() {
  const d = useData();
  const m = useMoney();
  const { nominal, shown, input } = useRun();
  const [year] = useFocusYear();
  const [target, setTarget] = useState(100_000);
  const view = d.plan.view;
  const reached = yearReaching(shown, target, view);
  const row = rowForYear(nominal, year);
  const needed = useMemo(() => monthlyNeeded(input, target / deflator(d, row), year, view), [input, target, d, row, year, view]);
  // Zero a month may only be enough because of lump sums.
  const lumps = d.plan.lumpSums.length > 0 && needed === 0 && monthlyNeeded({ ...input, contributions: { ...input.contributions, lumpSums: [] } }, target / deflator(d, row), year, view) !== 0;
  return (
    <Page title="Goal finder" back={BACK}>
      <Panel>
        <div className="grid grid-cols-1 gap-4">
          <NumberField label="Target value" prefix="£" value={target} min={1} max={1e10} onChange={setTarget} hint={d.settings.inflation.on ? "In today's money" : undefined} />
          <YearSelect label="Reach it by" />
          <ViewSwitch />
        </div>
      </Panel>
      <Panel>
        <h2 className="text-muted">At {m.full(d.plan.monthlyGbp)} a month, you reach {m.full(target)}</h2>
        <p className="mt-1 text-3xl font-bold">{reached === 'now' ? 'Already there' : reached ? `By the end of ${reached}` : `Not by ${nominal.rows.at(-1)!.column.year}`}</p>
        <h2 className="mt-6 text-muted">To reach it by the end of {year}, you need</h2>
        <p className="mt-1 text-3xl font-bold">{needed === null ? 'No amount is enough' : needed === 0 ? (lumps ? 'Nothing beyond your lump sums' : 'No more contributions') : `${m.hidden ? m.full(0) : `£${number(Math.ceil(needed), 0)}`} a month`}</p>
        {needed !== null && needed > 0 && <p className="mt-1 text-muted">Starting now, with your other contribution settings unchanged.</p>}
      </Panel>
      <Basis />
    </Page>
  );
}

export function BlendPage() {
  const d = useData();
  const m = useMoney();
  const { input, nominal } = useRun();
  const [year] = useFocusYear();
  const usable = d.scenarios.filter(isSelectable);
  const weights = d.settings.blend;
  const total = usable.reduce((n, s) => n + (weights[s.id] ?? 0), 0);
  const valid = Math.abs(total - 100) < 1e-6;
  const view = d.plan.view;
  const result = useMemo(() => {
    const parts = d.scenarios.filter(isSelectable).map((scenario) => ({ scenario, weight: d.settings.blend[scenario.id] ?? 0 }));
    return blend(input, parts, view);
  }, [d, input, view]);
  const real = (values: number[]) => values.map((v, i) => v * deflator(d, nominal.rows[i]!));
  const at = nominal.rows.findIndex((r) => r.column.year === year);
  return (
    <Page title="Probability blend" back={BACK}>
      <Panel>
        <p className="mb-3">Give each scenario your own chance of happening. Each one is used for both stocks.</p>
        <div className="grid grid-cols-1 gap-3">
          {usable.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-x-3">
              <span aria-hidden="true" className="min-w-0">{s.name}</span>
              <NumberField label={`${s.name} weight`} hideLabel compact suffix="%" value={weights[s.id] ?? 0} min={0} max={100} digits={2} onChange={(n) => setSettings({ blend: { ...weights, [s.id]: n } }, 'Blend weights', `blend-${s.id}`)} />
            </div>
          ))}
          <p className="flex justify-between border-t border-line pt-3 font-semibold"><span>Total</span><span>{number(total, 2)}%</span></p>
          {!valid && <Note kind="warn">Weights must total 100%. {total < 100 ? `Add ${number(100 - total, 2)}%.` : `Remove ${number(total - 100, 2)}%.`}</Note>}
        </div>
      </Panel>
      {valid && result && (
        <Panel title={`Weighted value at the end of ${year}`}>
          <p className="mb-3 text-3xl font-bold">{m.full(real(result.weighted)[at]!)}</p>
          <LineChart months={nominal.rows.map((r) => r.column.months)} years={nominal.rows.map((r) => r.column.year)} focus={year} onFocus={setFocusYear} full={m.full} hidden={m.hidden}
            series={[
              { id: 'w', name: 'Weighted', color: 'var(--s1)', values: real(result.weighted) },
              { id: 'h', name: 'Highest scenario', color: 'var(--s0)', dash: '6 4', values: real(result.high) },
              { id: 'l', name: 'Lowest scenario', color: 'var(--s0)', dash: '1 5', values: real(result.low) },
            ]}
            summary={`Weighted value ${m.full(real(result.weighted)[at]!)} at the end of ${year}, ranging from ${m.full(real(result.low)[at]!)} to ${m.full(real(result.high)[at]!)}.`} />
          <Note>A weighted average is not the most likely result. One extreme scenario can pull it far above the others.</Note>
        </Panel>
      )}
      <Basis scenarios="Your weighted scenarios" />
    </Page>
  );
}

export function Sensitivity() {
  const d = useData();
  const m = useMoney();
  const { input, nominal } = useRun();
  const [chosen] = useFocusYear();
  const year = useDeferredValue(chosen);
  const view = d.plan.view;
  const { base, bars } = useMemo(() => sensitivity(input, year, view), [input, year, view]);
  const f = deflator(d, rowForYear(nominal, year));
  const reach = Math.max(1, ...bars.flatMap((b) => [Math.abs(b.low - base), Math.abs(b.high - base)]));
  return (
    <Page title="What moves the result" back={BACK}>
      <Panel>
        <div className="grid grid-cols-1 gap-4"><YearSelect /><ViewSwitch /></div>
      </Panel>
      <Panel title={`Effect on ${m.full(base * f)}`}>
        <p className="mb-2 text-sm text-muted">One input changes at a time. Biggest effect first.</p>
        <p className="mb-4 flex gap-5 text-sm text-muted"><Key color="var(--s2)" text="Input lower" hatch /><Key color="var(--s1)" text="Input higher" /></p>
        <ol className="grid grid-cols-1 gap-4">
          {bars.map((b) => (
            <li key={b.id}>
              <div className="flex justify-between gap-3"><span className="font-medium">{b.label}</span><span className="shrink-0 text-sm text-muted">{b.change}</span></div>
              <div className="relative my-1 h-4" aria-hidden="true">
                <span className="absolute inset-y-[-3px] left-1/2 w-px bg-control" />
                {([[b.low, 'var(--s2)'], [b.high, 'var(--s1)']] as const).map(([v, color], i) => {
                  const w = (Math.abs(v - base) / reach) * 50;
                  const right = v >= base;
                  // When both ends fall on the same side, stack them so neither hides the other.
                  const same = (b.low >= base) === (b.high >= base);
                  return <span key={i} className={cx('absolute', right ? 'rounded-r-[4px]' : 'rounded-l-[4px]', i === 0 && 'hatch')} style={{ background: color, width: `${w}%`, ...(right ? { left: 'calc(50% + 1px)' } : { right: 'calc(50% + 1px)' }), height: same ? 7 : 16, top: same ? i * 9 : 0 }} />;
                })}
              </div>
              <div className="flex justify-between text-sm"><span><span className="text-muted">Lower </span>{m.gain((b.low - base) * f)}</span><span><span className="text-muted">Higher </span>{m.gain((b.high - base) * f)}</span></div>
            </li>
          ))}
        </ol>
      </Panel>
      <div className="px-4 sm:px-0"><Note>Changing today's price also changes what you count as paid in. Raising a tranche count or P/E alone ignores how they would move together in practice.</Note></div>
      <Basis />
    </Page>
  );
}
const Key = ({ color, text, hatch }: { color: string; text: string; hatch?: boolean }) => <span className="flex items-center gap-2"><span aria-hidden="true" className={cx('size-3 rounded-sm', hatch && 'hatch')} style={{ background: color }} />{text}</span>;

export function BreakEvenPage() {
  const { nominal, input } = useRun();
  const [year] = useFocusYear();
  const rows = breakEven(nominal, input, year);
  const mergedAt = mergedBreakEven(nominal, year);
  const row = rowForYear(nominal, year);
  const today = nominal.rows[0]!;
  const block = (name: string, at: number | null, projected: number | null, now: number | null) => (
    <Panel key={name} title={name}>
      {at === null ? <Note>You hold no shares by then.</Note> : (
        <>
          <p className="text-3xl font-bold">{price(at)}</p>
          <dl className="mt-2">
            {now !== null && <Detail label="Compared with today's price">{signedPercent(at / now - 1)}</Detail>}
            {projected !== null && <Detail label={`Projected for ${year}`}>{price(projected)}</Detail>}
            {projected !== null && <Detail label="Room before you lose money">{projected >= at ? percent(1 - at / projected) : 'None: projected below break-even'}</Detail>}
          </dl>
        </>
      )}
    </Panel>
  );
  return (
    <Page title="Break-even prices" back={BACK}>
      <Panel><YearSelect /><p className="mt-3">The share price at which you would only get back what you paid in, counting today's value as paid in. It uses the shares this scenario buys by the end of {year}, and ignores inflation.</p></Panel>
      {rows.map((r) => block(r.stock, r.priceUsd, r.projectedPrice, today.price[r.stock]))}
      {row.merged.active && block('Merged shares', mergedAt, row.merged.price, today.merged.price)}
      <Basis />
    </Page>
  );
}

export function Diversified() {
  const d = useData();
  const m = useMoney();
  const { nominal, shown } = useRun();
  const [year] = useFocusYear();
  const s = d.settings.diversified;
  const flat = flatReturn(nominal, s.rate).map((v, i) => v * deflator(d, nominal.rows[i]!));
  const at = nominal.rows.findIndex((r) => r.column.year === year);
  const yours = valueOf(shown.rows[at]!, d.plan.view);
  return (
    <Page title="Diversified comparison" back={BACK}>
      <Panel>
        <SliderField label="Flat annual return" suffix="%" scale={100} digits={2} min={-0.5} max={1} sliderMin={0} sliderMax={0.15} step={0.005} value={s.rate} onChange={(rate) => setSettings({ diversified: { ...s, rate } }, 'Diversified return', 'div')} />
        <p className="text-sm text-muted">The same starting value and the same contributions, on the same dates, growing at one steady rate that you choose.</p>
        <Toggle label="Show this line on Home" on={s.on} onChange={(on) => setSettings({ diversified: { ...s, on } }, 'Diversified line')} />
      </Panel>
      <Panel>
        <LineChart months={nominal.rows.map((r) => r.column.months)} years={nominal.rows.map((r) => r.column.year)} focus={year} onFocus={setFocusYear} full={m.full} hidden={m.hidden}
          series={[
            { id: 'you', name: 'Your plan', color: 'var(--s1)', values: shown.rows.map((r) => valueOf(r, d.plan.view)) },
            { id: 'flat', name: `At ${percent(s.rate)} a year`, color: 'var(--s3)', dash: '6 4', values: flat },
            { id: 'paid', name: 'Paid in', color: 'var(--s0)', dash: '1 5', values: shown.rows.map((r) => r.paidInGbp) },
          ]} summary={`At the end of ${year}: your plan ${m.full(yours)}, diversified ${m.full(flat[at]!)}.`} />
        <p className="mt-2">By {year}, your plan is {m.full(Math.abs(yours - flat[at]!))} {yours >= flat[at]! ? 'ahead' : 'behind'}.</p>
      </Panel>
      <Basis />
    </Page>
  );
}

export function MergerExplorer() {
  const d = useData();
  const today = useToday();
  const m = useMoney();
  const { nominal, shown, input } = useRun();
  const [year] = useFocusYear();
  const p = d.plan;
  const deal = nominal.merger;
  const row = rowForYear(shown, year);
  const when = deal.completionIndex === null ? null : nominal.rows[deal.completionIndex]!.column.year;
  const timing = mergerTiming(d, today);
  const share = p.terms === 'market' ? deal.spacexShare : input.merger.terms.kind === 'fixed' ? input.merger.terms.spacexShare : 0.5;
  const end = rowForYear(nominal, year);
  return (
    <Page title="Merger explorer" back={BACK}>
      <Panel>
        <div className="grid grid-cols-1 gap-4">
          <Segmented label="Deal terms" value={p.terms} onChange={(terms) => setPlan(terms === 'custom' && p.terms !== 'custom' ? { terms, customShare: Math.min(0.99, Math.max(0.01, Math.round(share * 100) / 100)) } : { terms }, 'Merger terms')}
            options={[{ value: 'market', label: 'Market ratio' }, { value: 'fixed', label: 'Set deal' }, { value: 'custom', label: 'Custom' }]} />
          {p.terms === 'custom' ? (
            <SliderField label="SpaceX holders get" suffix="%" scale={100} digits={2} min={0.01} max={0.99} step={0.01} value={p.customShare} onChange={(customShare) => setPlan({ customShare }, 'Deal split', 'deal')} ends={['Tesla holders favoured', 'SpaceX holders favoured']} />
          ) : <p>{p.terms === 'fixed' ? `${d.merger.fixedName}: SpaceX holders` : "At market prices, SpaceX holders"} get <strong>{percent(share, 2)}</strong> of the merged company.</p>}
          <SelectField label="Merger completes" value={p.mergerYear === null ? 'now' : String(p.mergerYear)} onChange={(v) => setPlan({ mergerYear: v === 'now' ? null : Number(v) }, 'Merger date')}
            options={[{ value: 'now', label: 'Today' }, ...(timing === 'passed' || timing === 'beyond' ? [{ value: String(p.mergerYear), label: `End of ${p.mergerYear}, ${timing === 'passed' ? 'now passed' : 'after your last year'}` }] : []), ...nominal.rows.slice(1).map((r) => ({ value: String(r.column.year), label: `End of ${r.column.year}` }))]} />
        </div>
      </Panel>
      {timing === 'passed' && <div className="px-4 sm:px-0"><Note kind="warn">{p.mergerYear} has passed, so the merger is counted as completing today.</Note></div>}
      {timing === 'beyond' ? <Panel><Note>The merger comes after {nominal.rows.at(-1)!.column.year}, the last year shown, so it has no effect here. Choose an earlier date, or a later last year in <a className="text-accent underline" href="#/more/settings">Settings</a>.</Note></Panel> : <Panel title="Effect of the deal terms alone">
        <p className="text-3xl font-bold">{Math.abs(deal.dayOneGbp) < 0.5 ? 'No gain or loss' : m.gain(deal.dayOneGbp)}</p>
        <p className="mt-1 text-muted">{when ? `On completion at the end of ${when}` : 'If it completed today'}, before any growth.</p>
        <dl className="mt-3">
          <Detail label="Your two holdings">{m.full(deal.separateValueGbp)}</Detail>
          <Detail label="Your merged shares">{m.full(deal.mergedValueGbp)}</Detail>
          <Detail label="Merged shares per TSLA">{number(deal.perTSLA, 6)}</Detail>
          <Detail label="Merged shares per SPCX">{number(deal.perSPCX, 6)}</Detail>
        </dl>
      </Panel>}
      <Panel title={`By the end of ${year}`}>
        <YearSelect />
        <dl className="mt-3">
          <Detail label="If merged" strong>{m.full(row.merged.valueGbp)}</Detail>
          <Detail label="As two stocks" strong>{m.full(row.totalGbp)}</Detail>
        </dl>
        {end.merged.active ? (
          <dl className="mt-3 border-t border-line pt-2">
            <Detail label="Merged gain since today">{m.gain(end.merged.gainGbp)}</Detail>
            <Detail label="Of which, deal terms on day one">{m.gain(deal.dayOneGbp)}</Detail>
            <Detail label="Of which, growth">{m.gain(end.merged.gainGbp - deal.dayOneGbp)}</Detail>
          </dl>
        ) : <Note>The merger has not completed by then, so both figures are the same.</Note>}
        {d.settings.inflation.on && <Note>The three gain lines are not adjusted for inflation.</Note>}
      </Panel>
      <Basis view="merged" />
    </Page>
  );
}

export function Weights() {
  const { nominal } = useRun();
  const [year] = useFocusYear();
  const w = (r: Row, s: 'TSLA' | 'SPCX') => (r.totalGbp > 0 ? r.valueGbp[s] / r.totalGbp : 0);
  const at = rowForYear(nominal, year);
  const biggest = w(at, 'TSLA') >= 0.5 ? 'TSLA' : 'SPCX';
  return (
    <Page title="Weights over time" back={BACK}>
      <Panel>
        <LineChart months={nominal.rows.map((r) => r.column.months)} years={nominal.rows.map((r) => r.column.year)} focus={year} onFocus={setFocusYear} max={1} axis={(n) => percent(n, 0)} full={(n) => percent(n)}
          series={[
            { id: 'T', name: 'TSLA', color: 'var(--s3)', values: nominal.rows.map((r) => w(r, 'TSLA')) },
            { id: 'S', name: 'SPCX', color: 'var(--s4)', dash: '6 4', values: nominal.rows.map((r) => w(r, 'SPCX')) },
          ]} summary={`TSLA is ${percent(w(nominal.rows[0]!, 'TSLA'))} of the portfolio today and ${percent(w(at, 'TSLA'))} at the end of ${year}.`} />
        <p className="mt-2">At the end of {year}, a 10% fall in {biggest} alone would take {percent(w(at, biggest) * 0.1)} off the portfolio.</p>
        <Note>Two companies led by the same person, in related industries, are likely to fall together.</Note>
      </Panel>
      <Basis view="separate" />
    </Page>
  );
}
