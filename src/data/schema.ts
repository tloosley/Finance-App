import * as v from 'valibot';

const num = (min: number, max: number) => v.pipe(v.number('must be a number'), v.finite('must be a number'), v.minValue(min, `must be at least ${min}`), v.maxValue(max, `must be at most ${max}`));
const above0 = (max: number) => v.pipe(v.number('must be a number'), v.finite('must be a number'), v.gtValue(0, 'must be more than zero'), v.maxValue(max, `must be at most ${max}`));
const text = v.pipe(v.string(), v.maxLength(400, 'is too long'));
const name = v.pipe(v.string(), v.trim(), v.minLength(1, 'needs a name'), v.maxLength(60, 'is too long'));
export const isoDate = v.pipe(v.string(), v.isoDate('must be a date like 2026-10-20'));
export const isoMonth = v.pipe(v.string(), v.regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'must be a month like 2027-01'));
const year = v.pipe(v.number(), v.integer('must be a whole year'), v.minValue(2020), v.maxValue(2100));
const list = (item: ReturnType<typeof num> | ReturnType<typeof above0>) => v.pipe(v.array(item), v.minLength(1), v.maxLength(10));
const rate = num(-0.95, 10);

const scenarioBase = {
  id: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
  name,
  origin: v.picklist(['builtin', 'imported', 'user']),
  description: v.optional(text),
  notes: v.optional(v.record(v.string(), text)),
};
const ascending = (a: number[]) => a.every((x, i) => i === 0 || x > a[i - 1]!);
const anchorYears = v.pipe(v.array(year), v.minLength(1), v.maxLength(10), v.check(ascending, 'must be in ascending order'));

export const DriverSchema = v.pipe(
  v.object({
    ...scenarioBase,
    kind: v.literal('drivers'),
    anchorYears,
    spacex: v.object({ revenueBn: list(above0(1e6)), netMargin: list(above0(1)), forwardPE: list(above0(10_000)), dilutionEarly: num(-0.5, 1), dilutionLate: num(-0.5, 1) }),
    tesla: v.object({ revenueBn: list(above0(1e6)), netMargin: list(above0(1)), forwardPE: list(above0(10_000)), dilution: num(-0.5, 1), tranches: list(num(0, 12)) }),
    earlyDilutionYears: num(0, 50),
    growthAfter: rate,
  }),
  v.check((s) => [s.spacex.revenueBn, s.spacex.netMargin, s.spacex.forwardPE, s.tesla.revenueBn, s.tesla.netMargin, s.tesla.forwardPE, s.tesla.tranches].every((a) => a.length === s.anchorYears.length), 'needs one value per anchor year'),
);
export const FairSchema = v.pipe(
  v.object({
    ...scenarioBase,
    kind: v.literal('fairValue'),
    anchorYears,
    spacexBn: list(num(-1e6, 1e7)),
    teslaBn: list(num(-1e6, 1e7)),
    referenceOnly: v.optional(v.boolean()),
  }),
  v.check((s) => s.spacexBn.length === s.anchorYears.length && s.teslaBn.length === s.anchorYears.length, 'needs one value per anchor year'),
  v.check((s) => s.referenceOnly === true || [...s.spacexBn, ...s.teslaBn].every((x) => x > 0), 'has a value of zero or less, so it can only be kept for reference'),
);
export const GrowthSchema = v.object({ ...scenarioBase, kind: v.literal('growth'), tslaGrowth: rate, spcxGrowth: rate });
export const ScenarioSchema = v.union([DriverSchema, FairSchema, GrowthSchema]);

const shares = num(0, 1e9);
export const AccountsSchema = v.object({ isa: shares, invest: shares, unassigned: shares });
export type Accounts = v.InferOutput<typeof AccountsSchema>;
export type Account = keyof Accounts;

export const CompanySchema = v.object({ spacexSharesBn: above0(1e4), teslaSharesBn: above0(1e4), sharesPerTrancheBn: num(0, 100), asOf: isoDate, baseYear: year });
export const MergerSchema = v.object({ mergedSharesBn: above0(1e4), fixedShare: num(0.01, 0.99), fixedName: name });

const monthly = num(0, 1e6);
const fraction = num(0, 1);
export const PlanSchema = v.object({
  monthlyGbp: monthly,
  splitSpacex: fraction,
  scenarioTSLA: v.string(),
  scenarioSPCX: v.string(),
  terms: v.picklist(['market', 'fixed', 'custom']),
  customShare: num(0.01, 0.99),
  mergerYear: v.nullable(year),
  view: v.picklist(['separate', 'merged']),
  annualIncrease: num(-0.5, 1),
  lumpSums: v.pipe(v.array(v.object({ month: isoMonth, amountGbp: num(0, 1e8) })), v.maxLength(100)),
  pause: v.nullable(v.pipe(v.object({ from: isoMonth, to: isoMonth }), v.check((p) => p.from <= p.to, 'must end after it starts'))),
  stopAfter: v.nullable(isoMonth),
  catchUp: v.union([v.object({ kind: v.literal('default') }), v.object({ kind: v.literal('year'), year }), v.object({ kind: v.literal('never'), growth: rate })]),
});
export type Plan = v.InferOutput<typeof PlanSchema>;

const PriceSchema = v.object({
  value: above0(1e6),
  date: isoDate,
  source: v.picklist(['demo', 'import', 'feed', 'manual']),
  manual: v.nullable(v.object({ value: above0(1e6), date: isoDate })),
});
export type PriceSlot = v.InferOutput<typeof PriceSchema>;

export const PurchaseSchema = v.object({
  id: v.string(),
  date: isoDate,
  stock: v.picklist(['TSLA', 'SPCX']),
  shares: above0(1e9),
  priceUsd: above0(1e6),
  fx: above0(100),
  account: v.picklist(['isa', 'invest', 'unassigned']),
  /** True for past purchases whose shares are already in the opening holdings. */
  alreadyHeld: v.boolean(),
});
export type Purchase = v.InferOutput<typeof PurchaseSchema>;

const SnapshotSchema = v.object({
  id: v.string(),
  date: isoDate,
  valueGbp: num(0, 1e18),
  weights: v.object({ TSLA: fraction, SPCX: fraction }),
  /** Year-end values the plan projected on that day. */
  projection: v.array(v.object({ year, valueGbp: num(0, 1e60) })),
  planName: v.string(),
});
export type Snapshot = v.InferOutput<typeof SnapshotSchema>;

const SettingsSchema = v.object({
  mode: v.picklist(['live', 'spreadsheet']),
  monthsRemaining: v.pipe(num(0, 12), v.integer('must be whole months')),
  horizon: v.pipe(year, v.maxValue(2046, 'must be 2046 or earlier')),
  focusYear: year,
  theme: v.picklist(['system', 'light', 'dark']),
  hideBalances: v.boolean(),
  /** Black, white and grey only. Optional, so data saved before it existed still loads. */
  redScreen: v.optional(v.boolean(), false),
  futureFx: v.object({ on: v.boolean(), rate: above0(100), byYear: year }),
  inflation: v.object({ on: v.boolean(), rate: num(-0.2, 1) }),
  diversified: v.object({ on: v.boolean(), rate: num(-0.5, 1) }),
  blend: v.record(v.string(), num(0, 100)),
  tax: v.object({ on: v.boolean(), allowanceGbp: num(0, 1e9), basicRate: fraction, higherRate: fraction, basicBandLeftGbp: num(0, 1e9), investShare: fraction }),
});

export const LIMITS = { lumpSums: 100, scenarios: 100, plans: 50 } as const;
export const DATA_VERSION = 2;
export const AppDataSchema = v.object({
  version: v.literal(DATA_VERSION),
  ready: v.boolean(),
  demo: v.boolean(),
  holdings: v.object({ TSLA: AccountsSchema, SPCX: AccountsSchema }),
  purchases: v.array(PurchaseSchema),
  snapshots: v.array(SnapshotSchema),
  prices: v.object({ TSLA: PriceSchema, SPCX: PriceSchema, GBPUSD: PriceSchema }),
  company: CompanySchema,
  merger: MergerSchema,
  scenarios: v.pipe(v.array(ScenarioSchema), v.minLength(1), v.maxLength(100)),
  /** Imported scenarios as first received, for "reset to original". */
  originals: v.array(ScenarioSchema),
  plan: PlanSchema,
  savedPlans: v.pipe(v.array(v.object({ id: v.string(), name, plan: PlanSchema })), v.maxLength(50)),
  settings: SettingsSchema,
});
export type AppData = v.InferOutput<typeof AppDataSchema>;

export const SetupSchema = v.object({
  format: v.literal('trading-projections-setup'),
  version: v.literal(1, 'was made for a different version of the app'),
  holdings: v.object({ TSLA: AccountsSchema, SPCX: AccountsSchema }),
  prices: v.object({ TSLA: above0(1e6), SPCX: above0(1e6), GBPUSD: above0(100), date: isoDate }),
  company: CompanySchema,
  merger: MergerSchema,
  plan: v.object({ monthlyGbp: monthly, splitSpacex: fraction, scenarioTSLA: v.string(), scenarioSPCX: v.string(), terms: v.picklist(['market', 'fixed']) }),
  monthsRemaining: v.pipe(num(0, 12), v.integer('must be whole months')),
  scenarios: v.array(ScenarioSchema),
});
export type Setup = v.InferOutput<typeof SetupSchema>;

/** First problem in plain words, for example "holdings › TSLA › isa must be at least 0". */
export function problem(issues: readonly v.BaseIssue<unknown>[]): string {
  const issue = issues[0];
  if (!issue) return 'The file could not be read.';
  const nested = issue.issues?.[0] ?? issue;
  const path = [...(issue.path ?? []), ...(nested === issue ? [] : (nested.path ?? []))].map((p) => String(p.key));
  const message = nested.message.startsWith('Invalid') ? 'is missing or not valid' : nested.message;
  return `${path.length ? path.join(' › ') : 'The file'} ${message}.`;
}
