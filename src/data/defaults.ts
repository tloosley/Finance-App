import { BUILTIN_SCENARIOS, DEMO_COMPANY } from './builtin.ts';
import { DATA_VERSION, type AppData, type Plan } from './schema.ts';

const clone = <T,>(x: T): T => structuredClone(x);
const DEMO_DATE = '2026-10-20';

export const DEFAULT_PLAN: Plan = {
  monthlyGbp: 200,
  splitSpacex: 0.4,
  scenarioTSLA: 'claude-base',
  scenarioSPCX: 'claude-base',
  terms: 'market',
  customShare: 0.5,
  mergerYear: null,
  view: 'separate',
  annualIncrease: 0,
  lumpSums: [],
  pause: null,
  stopAfter: null,
  catchUp: { kind: 'default' },
};

/** UK capital gains figures the tax estimate starts from. */
export const TAX_DEFAULTS = { on: false, allowanceGbp: 3000, basicRate: 0.18, higherRate: 0.24, basicBandLeftGbp: 0, investShare: 0 };

/** A fictional portfolio with round numbers. */
export function demoData(): AppData {
  const price = (value: number) => ({ value, date: DEMO_DATE, source: 'demo' as const, manual: null });
  return {
    version: DATA_VERSION,
    ready: false,
    demo: true,
    holdings: { TSLA: { isa: 10, invest: 0, unassigned: 0 }, SPCX: { isa: 20, invest: 0, unassigned: 0 } },
    purchases: [],
    snapshots: [],
    prices: { TSLA: price(400), SPCX: price(150), GBPUSD: price(1.3) },
    company: clone(DEMO_COMPANY),
    merger: { mergedSharesBn: 10, fixedShare: 0.5, fixedName: 'Even split (50/50)' },
    scenarios: clone([...BUILTIN_SCENARIOS]),
    originals: [],
    plan: clone(DEFAULT_PLAN),
    savedPlans: [],
    settings: {
      mode: 'live',
      monthsRemaining: 2,
      horizon: 2038,
      focusYear: 2036,
      theme: 'system',
      redScreen: false,
      hideBalances: false,
      futureFx: { on: false, rate: 1.3, byYear: 2030 },
      inflation: { on: false, rate: 0.025 },
      diversified: { on: false, rate: 0.07 },
      blend: { 'claude-bear': 25, 'claude-base': 50, 'claude-full-execution': 25 },
      tax: { ...TAX_DEFAULTS },
    },
  };
}
