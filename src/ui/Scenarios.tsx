import { useEffect, useRef, useState } from 'react';
import { firstYear, spacexWorking, teslaWorking, currentSharesBn, type AnchorWorking, type DriverScenario, type FairValueScenario, type GrowthScenario, type Scenario } from '../engine/index.ts';
import { BUILTIN_SCENARIOS } from '../data/builtin.ts';
import { same } from '../data/equal.ts';
import { repair } from '../data/migrate.ts';
import { LIMITS } from '../data/schema.ts';
import { findScenario, isSelectable, timelineOf } from '../data/select.ts';
import { getState, update } from '../data/store.ts';
import { DISCLAIMER, originName, Page } from './common.tsx';
import { number, percent, price, trillions } from './format.ts';
import { go, newId, setPlan, uniqueName, useData, useToday } from './hooks.ts';
import { Button, Detail, LinkRow, NameField, Note, NumberField, Panel, Segmented, Sheet, TextField, toast } from './kit.tsx';

const YEAR = { min: 2020, max: 2100, whole: true } as const;

export function Scenarios() {
  const d = useData();
  const [creating, setCreating] = useState(false);
  const inUse = (s: Scenario) => {
    const t = d.plan.scenarioTSLA === s.id;
    const x = d.plan.scenarioSPCX === s.id;
    return t && x ? 'In use for both stocks' : t ? 'In use for TSLA' : x ? 'In use for SPCX' : null;
  };
  const kind = (s: Scenario) => (s.kind === 'drivers' ? 'Built from revenue, margin and P/E' : s.kind === 'fairValue' ? 'Built from company values' : 'Steady growth');
  const groups = (['builtin', 'imported', 'user'] as const).map((o) => d.scenarios.filter((s) => s.origin === o)).filter((g) => g.length);
  return (
    <Page title="Scenarios" action={<Button disabled={d.scenarios.length >= LIMITS.scenarios} onClick={() => setCreating(true)}>New scenario</Button>}>
      {groups.map((g) => (
        <Panel key={g[0]!.origin} title={originName(g[0]!)}>
          <ul className="divide-y divide-line">
            {g.map((s) => <LinkRow key={s.id} href={`#/scenarios/${encodeURIComponent(s.id)}`} title={s.name} detail={[inUse(s), isSelectable(s) ? s.description ?? kind(s) : 'For reference only'].filter(Boolean).join('. ')} />)}
          </ul>
        </Panel>
      ))}
      {creating && <NewScenario onClose={() => setCreating(false)} />}
    </Page>
  );
}

function addScenario(s: Scenario, label: string) {
  update((x) => ({ ...x, scenarios: [...x.scenarios, { ...s, name: uniqueName(s.name, x.scenarios.map((y) => y.name)) }] }), label);
  go(`scenarios/${encodeURIComponent(s.id)}`);
}

function NewScenario({ onClose }: { onClose: () => void }) {
  const d = useData();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Scenario['kind']>('growth');
  const make = () => {
    const base = { id: `user-${newId()}`, name: name.trim(), origin: 'user' as const };
    const c = d.company;
    const cap = (stock: 'TSLA' | 'SPCX') => Math.max(1, Math.round((d.prices[stock].manual ?? d.prices[stock]).value * currentSharesBn(stock, c)));
    const s: Scenario =
      kind === 'growth' ? { ...base, kind, tslaGrowth: 0.08, spcxGrowth: 0.08 }
      : kind === 'fairValue' ? { ...base, kind, anchorYears: [2026, 2036, 2046], teslaBn: [1, 2, 4].map((k) => cap('TSLA') * k), spacexBn: [1, 2, 4].map((k) => cap('SPCX') * k) }
      : { ...structuredClone(BUILTIN_SCENARIOS[1]!), ...base, description: undefined, notes: undefined };
    onClose();
    addScenario(s, 'New scenario');
  };
  return (
    <Sheet title="New scenario" onClose={onClose}>
      <form className="grid grid-cols-1 gap-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) make(); }}>
        <TextField label="Name" value={name} onChange={setName} />
        <Segmented label="Type" value={kind} onChange={setKind} options={[{ value: 'growth', label: 'Steady growth' }, { value: 'fairValue', label: 'Company value' }, { value: 'drivers', label: 'Full drivers' }]} />
        <Note>{kind === 'growth' ? 'One annual growth rate for each stock, from today’s price.' : kind === 'fairValue' ? 'What you think each whole company is worth at three dates.' : 'Revenue, margin, share count and P/E at four dates. Starts as a copy of Claude: Base.'}</Note>
        <Button kind="main" type="submit" disabled={!name.trim()}>Create scenario</Button>
      </form>
    </Sheet>
  );
}

/** Removes a scenario, and says what any plan that used it will use instead. */
function deleteScenario(s: Scenario) {
  const before = getState().data;
  const uses = (p: { scenarioTSLA: string; scenarioSPCX: string }) => p.scenarioTSLA === s.id || p.scenarioSPCX === s.id;
  const plans = before.savedPlans.filter((p) => uses(p.plan)).length;
  update((x) => repair({ ...x, scenarios: x.scenarios.filter((y) => y.id !== s.id) }), 'Delete scenario');
  const now = getState().data;
  const instead = findScenario(now, before.plan.scenarioTSLA === s.id ? now.plan.scenarioTSLA : now.plan.scenarioSPCX).name;
  const fallback = findScenario(now, '').name;
  const affected = [uses(before.plan) && 'your plan', plans > 0 && `${plans} saved plan${plans > 1 ? 's' : ''}`].filter(Boolean).join(' and ');
  toast(`${s.name} deleted.${affected ? ` ${uses(before.plan) ? instead : fallback} replaces it in ${affected}.` : ''}`, true);
}

export function ScenarioEditor({ id, year }: { id: string; year?: number }) {
  const d = useData();
  const s = d.scenarios.find((x) => x.id === id);
  // Undoing the step that made this scenario takes it away, so go back to the list.
  const existed = useRef(false);
  useEffect(() => { if (s) existed.current = true; else if (existed.current) go('scenarios'); }, [s]);
  if (!s) return <Page title="Scenario not found" back={['#/scenarios', 'Scenarios']}><Panel><Note>It may have been deleted.</Note></Panel></Page>;
  const original = s.origin === 'builtin' ? BUILTIN_SCENARIOS.find((x) => x.id === id) : d.originals.find((x) => x.id === id);
  const changed = original && !same(original, s);
  const edit = (next: Scenario, key: string) => update((x) => ({ ...x, scenarios: x.scenarios.map((y) => (y.id === id ? next : y)) }), 'Scenario change', `${id}-${key}`);
  return (
    <Page title={s.name} back={['#/scenarios', 'Scenarios']}>
      <Panel>
        {s.description && <p className="mb-3">{s.description}.</p>}
        {!isSelectable(s) && <Note kind="warn">For reference only. A company value below zero cannot be used as a share price.</Note>}
        <p className="mb-3 text-sm text-muted">{originName(s)}{changed ? ', with your changes' : ''}. {isSelectable(s) ? 'Changes apply everywhere straight away.' : ''}</p>
        {s.origin === 'user' && <NameField label="Name" value={s.name} onChange={(name) => edit({ ...s, name }, 'name')} />}
        <div className="mt-3 flex flex-wrap gap-2">
          {isSelectable(s) && <Button kind="main" onClick={() => { setPlan({ scenarioTSLA: id, scenarioSPCX: id }, 'Scenario'); toast(`Using ${s.name} for both stocks`, true); }}>Use for both stocks</Button>}
          {isSelectable(s) && <Button disabled={d.scenarios.length >= LIMITS.scenarios} onClick={() => { addScenario({ ...structuredClone(s), id: `user-${newId()}`, origin: 'user', name: `${s.name.slice(0, 54)} copy` } as Scenario, 'Duplicate'); toast('Copy created', true); }}>Duplicate</Button>}
          {changed && <Button onClick={() => { edit(structuredClone(original), 'reset'); toast('Reset to original', true); }}>Reset to original</Button>}
          {s.origin === 'user' && <Button kind="danger" onClick={() => { go('scenarios'); deleteScenario(s); }}>Delete</Button>}
        </div>
      </Panel>
      {s.kind === 'drivers' ? <Drivers s={s} edit={edit} year={year} /> : s.kind === 'fairValue' ? <FairValue s={s} edit={edit} /> : <Growth s={s} edit={edit} />}
      <p className="px-4 text-sm text-muted sm:px-0">{DISCLAIMER}</p>
    </Page>
  );
}

type Edit = (next: Scenario, key: string) => void;
const replace = (list: number[], i: number, v: number) => list.map((x, j) => (j === i ? v : x));

function Growth({ s, edit }: { s: GrowthScenario; edit: Edit }) {
  return (
    <Panel title="Growth from today's price">
      <div className="grid grid-cols-1 gap-4">
        <NumberField label="TSLA, per year" suffix="%" scale={100} digits={3} min={-0.95} max={10} value={s.tslaGrowth} onChange={(tslaGrowth) => edit({ ...s, tslaGrowth }, 't')} />
        <NumberField label="SPCX, per year" suffix="%" scale={100} digits={3} min={-0.95} max={10} value={s.spcxGrowth} onChange={(spcxGrowth) => edit({ ...s, spcxGrowth }, 's')} />
        <Note>Company share counts stay at today's level.</Note>
      </div>
    </Panel>
  );
}

/** Limits that keep anchor years in ascending order. */
const between = (years: number[], i: number) => ({ min: (years[i - 1] ?? YEAR.min - 1) + 1, max: (years[i + 1] ?? YEAR.max + 1) - 1 });

function FairValue({ s, edit }: { s: FairValueScenario; edit: Edit }) {
  const d = useData();
  const locked = !isSelectable(s);
  return (
    <>
      {(['teslaBn', 'spacexBn'] as const).map((key) => {
        const stock = key === 'teslaBn' ? 'TSLA' : 'SPCX';
        const shares = currentSharesBn(stock, d.company);
        return (
          <Panel key={key} title={key === 'teslaBn' ? 'Tesla, whole company' : 'SpaceX, whole company'}>
            <div className="grid grid-cols-1 gap-4">
              {s.anchorYears.map((y, i) => (
                <div key={i}>
                  {locked ? <Detail label={`End of ${y}`}>{s[key][i]! < 0 ? '−' : ''}${number(Math.abs(s[key][i]!))}bn</Detail> : (
                    <NumberField label={`Value at the end of ${y}`} prefix="$" suffix="bn" min={0.001} max={1e7} value={s[key][i]!} onChange={(v) => edit({ ...s, [key]: replace(s[key], i, v) }, `${key}${i}`)} hint={`${price(s[key][i]! / shares)} a share, on ${number(shares)}bn shares`} />
                  )}
                </div>
              ))}
              {s.notes?.[key] && <Note>{s.notes[key]}</Note>}
            </div>
          </Panel>
        );
      })}
      {!locked && (
        <Panel title="Dates">
          <div className="grid grid-cols-3 gap-3">{s.anchorYears.map((y, i) => <NumberField key={i} label={`Date ${i + 1}`} whole value={y} {...between(s.anchorYears, i)} onChange={(v) => edit({ ...s, anchorYears: replace(s.anchorYears, i, v) }, `y${i}`)} />)}</div>
          <p className="mt-3 text-sm text-muted">Company share counts stay flat. In live mode, <a className="text-accent underline" href="#/more/options">choose when the price reaches this curve</a>.</p>
        </Panel>
      )}
    </>
  );
}

export function Working({ w, company }: { w: AnchorWorking; company: string }) {
  return (
    <div className="rounded-lg bg-sunken p-3">
      <h3 className="mb-1 font-semibold">How {w.year} reaches {price(w.price)}</h3>
      <dl>
        <Detail label="Revenue">${number(w.revenueBn)}bn</Detail>
        <Detail label={`Profit, at ${percent(w.profitBn / w.revenueBn, 2)} margin`}>${number(w.profitBn, 2)}bn</Detail>
        <Detail label={`EPS, on ${number(w.sharesBn, 3)}bn shares`}>{price(w.eps)}</Detail>
        <Detail label={`Price, at ${number(w.forwardPE)}x earnings`} strong>{price(w.price)}</Detail>
        <Detail label={`${company} would be worth`}>{trillions(w.marketCapTn)}</Detail>
      </dl>
    </div>
  );
}

function Drivers({ s, edit, year: wanted }: { s: DriverScenario; edit: Edit; year?: number }) {
  const d = useData();
  const today = useToday();
  const [at, setAt] = useState(() => Math.max(0, s.anchorYears.indexOf(wanted ?? 0)));
  const i = Math.min(at, s.anchorYears.length - 1);
  const year = s.anchorYears[i]!;
  const tesla = teslaWorking(s, d.company);
  const spacex = spacexWorking(s, d.company);
  const clash = tesla.filter((a) => !a.tranchesAgree);
  const passed = d.settings.mode === 'live' && year < firstYear(timelineOf(d, today));
  const T = (key: 'revenueBn' | 'netMargin' | 'forwardPE' | 'tranches', v: number) => edit({ ...s, tesla: { ...s.tesla, [key]: replace(s.tesla[key], i, v) } }, `t${key}${i}`);
  const S = (key: 'revenueBn' | 'netMargin' | 'forwardPE', v: number) => edit({ ...s, spacex: { ...s.spacex, [key]: replace(s.spacex[key], i, v) } }, `s${key}${i}`);
  const note = (k: string) => s.notes?.[k];
  const small = 1e-6;
  return (
    <>
      <div className="px-4 sm:px-0">
        <Segmented label="Anchor year" value={String(i)} onChange={(v) => setAt(Number(v))} options={s.anchorYears.map((y, n) => ({ value: String(n), label: String(y) }))} />
      </div>
      {passed && <div className="px-4 sm:px-0"><Note kind="warn">The end of {year} has passed, so live mode no longer uses these figures for prices.</Note></div>}
      {clash.length > 0 && (
        <div className="px-4 sm:px-0"><Note kind="warn">Award tranches do not match the market cap {clash.map((c) => `in ${c.year} (you have ${number(c.tranches)}, the market cap implies ${c.impliedTranches})`).join(', ')}.</Note></div>
      )}
      <Panel title={`Tesla at the end of ${year}`}>
        <div key={i} className="grid grid-cols-1 gap-4">
          <NumberField label="Forward revenue" prefix="$" suffix="bn" min={small} max={1e6} value={s.tesla.revenueBn[i]!} onChange={(v) => T('revenueBn', v)} hint={note('tesla.revenueBn')} />
          <NumberField label="Net margin" suffix="%" scale={100} min={small} max={1} digits={4} value={s.tesla.netMargin[i]!} onChange={(v) => T('netMargin', v)} hint={note('tesla.netMargin')} />
          <NumberField label="Forward P/E" suffix="x" min={small} max={10_000} value={s.tesla.forwardPE[i]!} onChange={(v) => T('forwardPE', v)} hint={note('tesla.forwardPE')} />
          <NumberField label="CEO-award tranches earned, 0 to 12" whole max={12} value={s.tesla.tranches[i]!} onChange={(v) => T('tranches', v)} hint={`Market cap implies ${tesla[i]!.impliedTranches}.${note('tesla.tranches') ? ` ${note('tesla.tranches')}` : ''}`} />
          <Working w={tesla[i]!} company="Tesla" />
        </div>
      </Panel>
      <Panel title={`SpaceX at the end of ${year}`}>
        <div key={i} className="grid grid-cols-1 gap-4">
          <NumberField label="Forward revenue" prefix="$" suffix="bn" min={small} max={1e6} value={s.spacex.revenueBn[i]!} onChange={(v) => S('revenueBn', v)} hint={note('spacex.revenueBn')} />
          <NumberField label="Net margin" suffix="%" scale={100} min={small} max={1} digits={4} value={s.spacex.netMargin[i]!} onChange={(v) => S('netMargin', v)} hint={note('spacex.netMargin')} />
          <NumberField label="Forward P/E" suffix="x" min={small} max={10_000} value={s.spacex.forwardPE[i]!} onChange={(v) => S('forwardPE', v)} hint={note('spacex.forwardPE')} />
          <Working w={spacex[i]!} company="SpaceX" />
        </div>
      </Panel>
      <Panel title="All years">
        <div className="grid grid-cols-1 gap-4">
          <NumberField label="Tesla dilution, per year" suffix="%" scale={100} digits={4} min={-0.5} max={1} value={s.tesla.dilution} onChange={(dilution) => edit({ ...s, tesla: { ...s.tesla, dilution } }, 'td')} hint={note('tesla.dilution')} />
          <NumberField label={`SpaceX dilution, first ${number(s.earlyDilutionYears)} years`} suffix="%" scale={100} digits={4} min={-0.5} max={1} value={s.spacex.dilutionEarly} onChange={(dilutionEarly) => edit({ ...s, spacex: { ...s.spacex, dilutionEarly } }, 'd1')} hint={note('spacex.dilutionEarly')} />
          <NumberField label="SpaceX dilution after that" suffix="%" scale={100} digits={4} min={-0.5} max={1} value={s.spacex.dilutionLate} onChange={(dilutionLate) => edit({ ...s, spacex: { ...s.spacex, dilutionLate } }, 'd2')} />
          <NumberField label="Years at the higher SpaceX dilution rate" max={50} value={s.earlyDilutionYears} onChange={(earlyDilutionYears) => edit({ ...s, earlyDilutionYears }, 'dy')} />
          <NumberField label={`Share-price growth after ${s.anchorYears.at(-1)}`} suffix="%" scale={100} digits={4} min={-0.95} max={10} value={s.growthAfter} onChange={(growthAfter) => edit({ ...s, growthAfter }, 'g')} hint={note('growthAfter')} />
          <fieldset>
            <legend className="mb-1 font-medium">Anchor years</legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{s.anchorYears.map((y, n) => <NumberField key={n} label={`Anchor ${n + 1}`} whole value={y} {...between(s.anchorYears, n)} onChange={(v) => edit({ ...s, anchorYears: replace(s.anchorYears, n, v) }, `y${n}`)} />)}</div>
          </fieldset>
        </div>
      </Panel>
    </>
  );
}
