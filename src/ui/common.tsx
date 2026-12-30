import type { ReactNode } from 'react';
import { firstYear, type Scenario } from '../engine/index.ts';
import type { AppData, Plan } from '../data/schema.ts';
import { catchUpNote, findScenario, isSelectable, timelineOf } from '../data/select.ts';
import { daysBetween, PRICE_KEYS, STALE_DAYS } from '../data/prices.ts';
import { date, number, percent } from './format.ts';
import { setPlan, useData, useToday } from './hooks.ts';
import { cx, Icon, Note, SelectField, Segmented, SliderField } from './kit.tsx';

export const DISCLAIMER = 'Scenario output, not a forecast or financial advice.';

export function termsName(d: AppData, plan: Plan = d.plan): string {
  return plan.terms === 'market' ? 'Market price ratio' : plan.terms === 'fixed' ? d.merger.fixedName : `Custom: ${percent(plan.customShare)} to SpaceX holders`;
}

export function scenarioNames(d: AppData, plan: Plan = d.plan): string {
  const [t, s] = [findScenario(d, plan.scenarioTSLA).name, findScenario(d, plan.scenarioSPCX).name];
  return t === s ? `${t} for both stocks` : `${t} for TSLA, ${s} for SPCX`;
}

/** When the chosen merger happens, given that its year may have passed or be after the last year shown. */
export function mergerTiming(d: AppData, today: string, plan: Plan = d.plan): 'now' | 'passed' | 'beyond' | 'later' {
  if (plan.mergerYear === null) return 'now';
  const first = firstYear(timelineOf(d, today));
  return plan.mergerYear < first ? 'passed' : plan.mergerYear > Math.max(first, d.settings.horizon) ? 'beyond' : 'later';
}

/** Options that are switched on and change the standard result. */
export function activeExtras(d: AppData, today: string, plan: Plan = d.plan): string[] {
  const s = d.settings;
  const when = mergerTiming(d, today, plan);
  return [
    s.inflation.on && `in today's money at ${percent(s.inflation.rate)} inflation`,
    s.futureFx.on && `GBPUSD moving to ${number(s.futureFx.rate)} by ${s.futureFx.byYear}`,
    plan.annualIncrease !== 0 && `contributions rising ${percent(plan.annualIncrease)} a year`,
    plan.lumpSums.length > 0 && `${plan.lumpSums.length} lump sum${plan.lumpSums.length > 1 ? 's' : ''}`,
    plan.pause && 'a contribution pause',
    plan.stopAfter && 'contributions that stop',
    plan.view === 'merged' && when === 'later' && `merger at the end of ${plan.mergerYear}`,
    plan.view === 'merged' && when === 'beyond' && `no merger yet, because ${plan.mergerYear} is after the last year shown`,
    plan.view === 'merged' && when === 'passed' && `merger counted as today, because ${plan.mergerYear} has passed`,
  ].filter((x): x is string => Boolean(x));
}

/** Always says which scenario and mode produced a number. */
export function Basis({ plan, view, scenarios, className }: { plan?: Plan; view?: 'separate' | 'merged'; scenarios?: string; className?: string }) {
  const d = useData();
  const today = useToday();
  const p = plan ?? d.plan;
  const v = view ?? p.view;
  const extras = activeExtras(d, today, { ...p, view: v });
  const joins = scenarios ? null : catchUpNote(d, today, p);
  return (
    <div className={cx('px-4 text-sm text-muted sm:px-0', className)}>
      <p>
        <span className="font-medium text-ink">{scenarios ?? scenarioNames(d, p)}</span>. {d.settings.mode === 'live' ? `Live mode, from ${date(today)}` : `Spreadsheet mode, ${d.settings.monthsRemaining} months left in 2026`}
        {v === 'merged' ? `. Merged company, using ${termsName(d, p)}` : ''}{joins ? `. ${joins}` : ''}{extras.length ? `. Includes ${extras.join(', ')}` : ''}.
      </p>
      <p className="mt-1">{DISCLAIMER}</p>
    </div>
  );
}

export function ViewSwitch() {
  const d = useData();
  return (
    <Segmented label="Holding view" value={d.plan.view} onChange={(view) => setPlan({ view }, 'View')} options={[{ value: 'separate', label: 'Two stocks' }, { value: 'merged', label: 'If merged' }]} />
  );
}

export const originName = (s: Scenario) => (s.origin === 'builtin' ? 'Built in' : s.origin === 'imported' ? 'Imported' : 'Your own');
export const scenarioOptions = (d: AppData) => d.scenarios.filter(isSelectable).map((s) => ({ value: s.id, label: s.name, group: originName(s) }));

export function ScenarioPickers() {
  const d = useData();
  const options = scenarioOptions(d);
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <SelectField label="TSLA scenario" value={d.plan.scenarioTSLA} options={options} onChange={(scenarioTSLA) => setPlan({ scenarioTSLA }, 'TSLA scenario')} />
      <SelectField label="SPCX scenario" value={d.plan.scenarioSPCX} options={options} onChange={(scenarioSPCX) => setPlan({ scenarioSPCX }, 'SPCX scenario')} />
    </div>
  );
}

export function MoneyControls() {
  const d = useData();
  const hidden = d.settings.hideBalances;
  return (
    <>
      <SliderField label="Monthly amount" prefix="£" value={d.plan.monthlyGbp} min={0} max={1e6} sliderMax={2000} step={25} masked={hidden} onChange={(monthlyGbp) => setPlan({ monthlyGbp }, 'Monthly amount', 'monthly')} />
      <SliderField label="Split to SpaceX" suffix="%" scale={100} value={d.plan.splitSpacex} min={0} max={1} step={0.05} digits={2} onChange={(splitSpacex) => setPlan({ splitSpacex }, 'Split', 'split')} ends={['All Tesla', 'All SpaceX']} />
    </>
  );
}

/** Warns when any price in use is out of date. */
export function StalePrices() {
  const d = useData();
  const today = useToday();
  const used = PRICE_KEYS.map((k) => ({ k, slot: d.prices[k], date: (d.prices[k].manual ?? d.prices[k]).date }));
  const old = used.filter((u) => daysBetween(u.date, today) > STALE_DAYS);
  const manual = used.filter((u) => u.slot.manual);
  const oldest = used.map((u) => u.date).sort()[0]!;
  return (
    <a href="#/more/prices" className={cx('inline-flex min-h-11 items-center gap-1.5 text-sm underline-offset-4 hover:underline', old.length ? 'text-warn-ink' : 'text-muted')}>
      {old.length > 0 && <Icon name="warn" size={18} />}
      {old.length ? `Prices from ${date(oldest)}, now out of date` : `Prices from ${date(oldest)}`}
      {manual.length ? `, ${manual.map((m) => m.k).join(' and ')} set by hand` : ''}
    </a>
  );
}

export const Page = ({ title, back, children, action }: { title: string; back?: [string, string]; children: ReactNode; action?: ReactNode }) => (
  <>
    <header className="px-4 pt-2 pb-3 sm:px-0">
      {back && <a href={back[0]} className="-ml-1.5 inline-flex min-h-11 items-center text-accent"><Icon name="back" size={20} />{back[1]}</a>}
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h1 tabIndex={-1} className="min-w-0 text-2xl font-bold tracking-tight wrap-break-word">{title}</h1>
        {action}
      </div>
    </header>
    <div className="grid grid-cols-1 gap-4">{children}</div>
  </>
);

export function HorizonNote() {
  const d = useData();
  const today = useToday();
  const first = firstYear(timelineOf(d, today));
  return first > d.settings.horizon ? <Note kind="warn">Your last year has passed, so only {first} is shown. Choose a later one in Settings.</Note> : null;
}
