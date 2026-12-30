import * as v from 'valibot';
import { BUILTIN_SCENARIOS } from './builtin.ts';
import { TAX_DEFAULTS } from './defaults.ts';
import { AppDataSchema, DATA_VERSION, problem, type AppData } from './schema.ts';

type Loose = Record<string, unknown>;
const isObject = (x: unknown): x is Loose => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Each step takes data at version n and returns version n + 1. Never edit a released step. */
const steps: Record<number, (d: Loose) => Loose> = {
  // v2 split holdings by account and added purchases, snapshots and the tax estimate.
  1: (d) => {
    const held = isObject(d.holdings) ? d.holdings : {};
    const spread = (x: unknown) => ({ isa: 0, invest: 0, unassigned: x });
    return {
      ...d,
      version: 2,
      holdings: { TSLA: spread(held.TSLA), SPCX: spread(held.SPCX) },
      purchases: [],
      snapshots: [],
      settings: { ...(isObject(d.settings) ? d.settings : {}), tax: { ...TAX_DEFAULTS } },
    };
  },
};

export type Loaded = { ok: true; data: AppData } | { ok: false; error: string };

export function loadData(raw: unknown): Loaded {
  if (!isObject(raw) || typeof raw.version !== 'number') return { ok: false, error: 'This is not Trading Projections data.' };
  if (raw.version > DATA_VERSION) return { ok: false, error: 'This data was saved by a newer version of the app. Update the app, then try again.' };
  let data = raw;
  while ((data.version as number) < DATA_VERSION) {
    const step = steps[data.version as number];
    if (!step) return { ok: false, error: `Data version ${String(data.version)} is not supported.` };
    data = step(data);
  }
  const parsed = v.safeParse(AppDataSchema, data);
  if (!parsed.success) return { ok: false, error: problem(parsed.issues) };
  return { ok: true, data: repair(parsed.output) };
}

/** Points any plan at a scenario that still exists and can be selected, putting the built-in ones back if none can. */
export function repair(given: AppData): AppData {
  const selectable = given.scenarios.some((s) => !(s.kind === 'fairValue' && s.referenceOnly));
  const d = selectable ? given : { ...given, scenarios: [...structuredClone(BUILTIN_SCENARIOS), ...given.scenarios] };
  const usable = d.scenarios.filter((s) => !(s.kind === 'fairValue' && s.referenceOnly)).map((s) => s.id);
  const pick = (id: string) => (usable.includes(id) ? id : (usable[0] ?? id));
  const fix = <P extends { scenarioTSLA: string; scenarioSPCX: string }>(p: P): P => ({ ...p, scenarioTSLA: pick(p.scenarioTSLA), scenarioSPCX: pick(p.scenarioSPCX) });
  return { ...d, plan: fix(d.plan), savedPlans: d.savedPlans.map((s) => ({ ...s, plan: fix(s.plan) })) };
}
