import { useMemo, useState } from 'react';
import { rowForYear, valueOf, type View } from '../engine/index.ts';
import { LIMITS, type Plan } from '../data/schema.ts';
import { findScenario, isSelectable } from '../data/select.ts';
import { update } from '../data/store.ts';
import { activeExtras, Basis, Page, termsName } from './common.tsx';
import { DataTable, LineChart, pattern, Swatch, type Series } from './Chart.tsx';
import { gainPercent, percent } from './format.ts';
import { newId, runPlan, setFocusYear, uniqueName, useData, useFocusYear, useMoney, useToday } from './hooks.ts';
import { Button, cx, LinkRow, Note, Panel, Segmented, Sheet, TextField, toast } from './kit.tsx';

const COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)'];

export function Compare() {
  const d = useData();
  const red = d.settings.redScreen;
  const today = useToday();
  const m = useMoney();
  const [year] = useFocusYear();
  const [views, setViews] = useState<View | 'both'>('separate');
  const usable = d.scenarios.filter(isSelectable);
  // Each slot is a colour, so a line keeps its colour while others come and go.
  const [slots, setSlots] = useState<(string | null)[]>(() => {
    const ids = [...new Set([d.plan.scenarioTSLA, d.plan.scenarioSPCX, ...usable.map((s) => s.id)])].slice(0, 3);
    return COLORS.map((_, i) => ids[i] ?? null);
  });
  const limit = views === 'both' ? 3 : COLORS.length;
  const chosen = slots.filter((s) => s !== null && usable.some((u) => u.id === s));

  const runs = useMemo(
    () => new Map(usable.map((s) => [s.id, runPlan(d, today, { ...d.plan, scenarioTSLA: s.id, scenarioSPCX: s.id }).shown])),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `usable` is derived from d
    [d, today],
  );
  const shownViews: View[] = views === 'both' ? ['separate', 'merged'] : [views];
  const series: Series[] = slots.flatMap((id, slot) => {
    const run = id && runs.get(id);
    if (!run) return [];
    return shownViews.map((view) => ({
      id: `${id}-${view}`,
      name: findScenario(d, id).name + (views === 'both' ? (view === 'merged' ? ', merged' : ', two stocks') : ''),
      color: COLORS[slot]!,
      // Without colour, the pattern names the scenario and thickness marks the merged one.
      dash: red ? pattern(slot) : views === 'both' && view === 'merged' ? '6 4' : undefined,
      weight: red && views === 'both' ? (view === 'merged' ? 5 : 2) : undefined,
      values: run.rows.map((r) => valueOf(r, view)),
    }));
  });
  const any = runs.values().next().value!;
  const ranked = usable
    .flatMap((s) => shownViews.map((view) => ({ name: s.name, view, row: rowForYear(runs.get(s.id)!, year) })))
    .map((x) => ({ ...x, value: valueOf(x.row, x.view) }))
    .sort((a, b) => b.value - a.value);

  const flip = (id: string) =>
    setSlots((now) => {
      if (now.includes(id)) return now.map((s) => (s === id ? null : s));
      const free = now.indexOf(null);
      return free < 0 ? now : now.map((s, i) => (i === free ? id : s));
    });
  const changeViews = (v: View | 'both') => {
    setViews(v);
    if (v === 'both') setSlots((now) => { let kept = 0; return now.map((s) => (s && ++kept <= 3 ? s : null)); });
  };

  return (
    <Page title="Compare">
      <Panel>
        <div className="grid grid-cols-1 gap-4">
          <Segmented label="What to compare" value={views} onChange={changeViews} options={[{ value: 'separate', label: 'Two stocks' }, { value: 'merged', label: 'If merged' }, { value: 'both', label: 'Both' }]} />
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Scenarios, used for both stocks (up to {limit})</legend>
            <div className="flex flex-wrap gap-2">
              {usable.map((s) => {
                const slot = slots.indexOf(s.id);
                const on = slot >= 0;
                return (
                  <button key={s.id} type="button" aria-pressed={on} disabled={!on && chosen.length >= limit} onClick={() => flip(s.id)}
                    className={cx('inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-left disabled:opacity-50', on ? 'border-ink bg-surface font-medium' : 'border-control bg-surface text-muted')}>
                    {on && red ? <Swatch color={COLORS[slot]!} dash={pattern(slot)} wide /> : <span aria-hidden="true" className="size-3 rounded-full border-2" style={{ borderColor: on ? COLORS[slot] : 'var(--control)', background: on ? COLORS[slot] : 'transparent' }} />}
                    {s.name}
                  </button>
                );
              })}
            </div>
          </fieldset>
          {series.length ? (
            <LineChart months={any.rows.map((r) => r.column.months)} years={any.rows.map((r) => r.column.year)} series={series} focus={year} onFocus={setFocusYear} full={m.full} hidden={m.hidden}
              summary={`At the end of ${year}: ${series.map((s) => `${s.name} ${m.full(s.values[any.rows.findIndex((r) => r.column.year === year)] ?? 0)}`).join('; ')}.`} />
          ) : <Note>Choose at least one scenario to draw a line.</Note>}
        </div>
      </Panel>
      <Panel title={`Ranked at the end of ${year}`}>
        <DataTable caption={`Scenarios ranked by value at the end of ${year}`} head={['Scenario', 'Value', 'Gain']}
          rows={ranked.map((r, i) => [`${i + 1}. ${r.name}${views === 'both' ? (r.view === 'merged' ? ' (merged)' : ' (two stocks)') : ''}`, m.full(r.value), gainPercent(r.value - r.row.paidInGbp, r.row.paidInGbp)])} />
      </Panel>
      <Basis scenarios="Each scenario, for both stocks" view={views === 'separate' ? 'separate' : 'merged'} />
      <Panel title="Analysis">
        <ul className="divide-y divide-line">
          <LinkRow href="#/compare/plans" title="Saved plans" detail="Put different monthly amounts and splits side by side" />
          <LinkRow href="#/compare/goal" title="Goal finder" detail="When you reach a target, and what it takes" />
          <LinkRow href="#/compare/blend" title="Probability blend" detail="Weight the scenarios yourself" />
          <LinkRow href="#/compare/sensitivity" title="What moves the result" detail="Which inputs matter most" />
          <LinkRow href="#/compare/breakeven" title="Break-even prices" detail="Where you only get back what you paid in" />
          <LinkRow href="#/compare/diversified" title="Diversified comparison" detail="The same money at a flat return" />
          <LinkRow href="#/compare/merger" title="Merger explorer" detail="Deal split, date and day-one effect" />
          <LinkRow href="#/compare/weights" title="Weights over time" detail="How concentrated you become" />
        </ul>
      </Panel>
    </Page>
  );
}

export function Plans() {
  const d = useData();
  const today = useToday();
  const m = useMoney();
  const [year] = useFocusYear();
  const red = d.settings.redScreen;
  const full = d.savedPlans.length >= LIMITS.plans;
  // The plan being copied under a new name; `after` is the saved plan it came from.
  const [naming, setNaming] = useState<{ name: string; plan: Plan; after?: string; copy?: boolean } | null>(null);
  const list = [{ id: 'current', name: 'Current plan', plan: d.plan }, ...d.savedPlans];
  // Each slot is a colour, as on Compare. Six lines at most.
  const [slots, setSlots] = useState<(string | null)[]>(() => COLORS.map((_, i) => list[i]?.id ?? null));
  const picked = slots.flatMap((id) => list.find((p) => p.id === id) ?? []);
  const place = (now: (string | null)[], id: string) => {
    const free = now.findIndex((s) => s === null || !list.some((p) => p.id === s));
    return free < 0 ? now : now.map((s, i) => (i === free ? id : s));
  };
  const runs = useMemo(() => picked.map((p) => runPlan(d, today, p.plan).shown), [d, today, slots]); // eslint-disable-line react-hooks/exhaustive-deps -- picked is derived from these
  const color = (id: string) => COLORS[slots.indexOf(id)]!;
  const first = runs[0];
  const describe = (p: Plan) => `${findScenario(d, p.scenarioTSLA).name} for TSLA, ${findScenario(d, p.scenarioSPCX).name} for SPCX`;
  const save = () => {
    const typed = naming?.name.trim();
    if (!naming || !typed) return;
    const id = newId();
    const name = uniqueName(typed, list.map((p) => p.name));
    update((x) => {
      // A copy goes straight below the plan it came from.
      const at = x.savedPlans.findIndex((p) => p.id === naming.after);
      const cut = at < 0 ? x.savedPlans.length : at + 1;
      return { ...x, savedPlans: [...x.savedPlans.slice(0, cut), { id, name, plan: structuredClone(naming.plan) }, ...x.savedPlans.slice(cut)] };
    }, naming.copy ? 'Duplicate plan' : 'Save plan');
    setSlots((now) => place(now, id));
    setNaming(null);
    toast(naming.copy ? `${name} created` : 'Plan saved', true);
  };
  return (
    <Page title="Saved plans" back={['#/compare', 'Compare']}>
      <Panel>
        <p className="mb-3">A plan keeps your monthly amount, split, scenarios, merger terms and contribution changes. Holdings and prices are shared by every plan.</p>
        <Button kind="main" disabled={full} onClick={() => setNaming({ name: m.hidden ? 'My plan' : `£${d.plan.monthlyGbp} a month`, plan: d.plan })}>Save current plan</Button>
      </Panel>
      {first && list.length > 1 && (
        <Panel title="Side by side">
          <LineChart months={first.rows.map((r) => r.column.months)} years={first.rows.map((r) => r.column.year)} focus={year} onFocus={setFocusYear} full={m.full} hidden={m.hidden}
            series={picked.map((p, i) => ({ id: p.id, name: p.name, color: color(p.id), dash: red ? pattern(slots.indexOf(p.id)) : p.id === 'current' ? '6 4' : undefined, values: runs[i]!.rows.map((r) => valueOf(r, p.plan.view)) }))}
            summary={`Value at the end of ${year} for ${picked.map((p) => p.name).join(', ')}.`} />
          <DataTable caption={`Plans at the end of ${year}`} head={['At ' + year, ...picked.map((p) => p.name)]}
            rows={[
              ['Value', ...picked.map((p, i) => m.full(valueOf(rowForYear(runs[i]!, year), p.plan.view)))],
              ['Paid in', ...picked.map((_, i) => m.full(rowForYear(runs[i]!, year).paidInGbp))],
              ['Gain', ...picked.map((p, i) => m.gain(valueOf(rowForYear(runs[i]!, year), p.plan.view) - rowForYear(runs[i]!, year).paidInGbp))],
              ['Monthly', ...picked.map((p) => m.full(p.plan.monthlyGbp))],
              ['To SpaceX', ...picked.map((p) => percent(p.plan.splitSpacex, 0))],
              ['Holding', ...picked.map((p) => (p.plan.view === 'merged' ? 'If merged' : 'Two stocks'))],
            ]} />
        </Panel>
      )}
      <Panel title="Your plans">
        {list.length > COLORS.length && <Note>Tick up to {COLORS.length} to compare.</Note>}
        <ul className="divide-y divide-line">
          {list.map((p) => (
            <li key={p.id} className="py-3">
              <div className="flex items-center gap-3">
                <input type="checkbox" id={`plan-${p.id}`} className="size-6 accent-(--accent)" checked={slots.includes(p.id)} disabled={!slots.includes(p.id) && picked.length >= COLORS.length} onChange={() => setSlots((now) => (now.includes(p.id) ? now.map((s) => (s === p.id ? null : s)) : place(now, p.id)))} />
                <label htmlFor={`plan-${p.id}`} className="flex min-h-11 min-w-0 flex-1 items-center font-medium wrap-anywhere">{p.name}</label>
              </div>
              <p className="pl-9 text-sm text-muted">{m.full(p.plan.monthlyGbp)} a month, {percent(p.plan.splitSpacex, 0)} to SpaceX. {describe(p.plan)}.{p.plan.view === 'merged' ? ` Merged, using ${termsName(d, p.plan)}.` : ''}{activeExtras({ ...d, settings: { ...d.settings, inflation: { ...d.settings.inflation, on: false }, futureFx: { ...d.settings.futureFx, on: false } } }, today, p.plan).map((x) => ` With ${x}.`)}</p>
              <div className="flex flex-wrap gap-x-1 pl-7">
                {p.id !== 'current' && <>
                  <Button kind="quiet" className="px-2!" onClick={() => { update((x) => ({ ...x, plan: structuredClone(p.plan) }), 'Use plan'); toast(`Now using ${p.name}`, true); }}>Use</Button>
                  <Button kind="quiet" className="px-2!" onClick={() => { update((x) => ({ ...x, savedPlans: x.savedPlans.map((s) => (s.id === p.id ? { ...s, plan: structuredClone(x.plan) } : s)) }), 'Update plan'); toast(`${p.name} now matches your current plan`, true); }}>Update</Button>
                  <Button kind="quiet" className="px-2!" onClick={() => { update((x) => ({ ...x, savedPlans: x.savedPlans.filter((s) => s.id !== p.id) }), 'Delete plan'); toast(`${p.name} deleted`, true); }}>Delete</Button>
                </>}
                <Button kind="quiet" className="px-2!" disabled={full} aria-label={`Duplicate ${p.name}`} onClick={() => setNaming({ name: uniqueName(`${p.name.slice(0, 50)} copy`, list.map((x) => x.name)), plan: p.plan, after: p.id, copy: true })}>Duplicate</Button>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
      <Basis scenarios="Each plan's own scenarios" view="separate" />
      {naming !== null && (
        <Sheet title={naming.copy ? 'Duplicate plan' : 'Save plan'} onClose={() => setNaming(null)}>
          <form onSubmit={(e) => { e.preventDefault(); save(); }} className="grid grid-cols-1 gap-4">
            <TextField label="Name" value={naming.name} onChange={(name) => setNaming({ ...naming, name })} hint={naming.copy ? 'To change the copy, tap Use, change your plan, then come back and tap Update.' : undefined} />
            <Button kind="main" type="submit" disabled={!naming.name.trim()}>{naming.copy ? 'Create copy' : 'Save plan'}</Button>
          </form>
        </Sheet>
      )}
    </Page>
  );
}
