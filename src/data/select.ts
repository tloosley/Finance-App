import { resolveCatchUpYear, type ProjectionInputs, type Scenario, type Stock, type TimelineInput } from '../engine/index.ts';
import type { Account, AppData, Plan } from './schema.ts';

export const isSelectable = (s: Scenario): boolean => !(s.kind === 'fairValue' && s.referenceOnly === true);
export const findScenario = (d: AppData, id: string): Scenario => d.scenarios.find((s) => s.id === id) ?? d.scenarios.find(isSelectable) ?? d.scenarios[0]!;

export function sharesIn(d: AppData, stock: Stock, account: Account): number {
  return d.purchases.reduce((n, p) => (p.stock === stock && p.account === account && !p.alreadyHeld ? n + p.shares : n), d.holdings[stock][account]);
}
export const heldShares = (d: AppData, stock: Stock): number => sharesIn(d, stock, 'isa') + sharesIn(d, stock, 'invest') + sharesIn(d, stock, 'unassigned');

export const priceOf = (d: AppData, key: 'TSLA' | 'SPCX' | 'GBPUSD'): number => (d.prices[key].manual ?? d.prices[key]).value;

export function timelineOf(d: AppData, today: string): TimelineInput {
  const { mode, monthsRemaining, horizon } = d.settings;
  return mode === 'live' ? { mode, today, horizon } : { mode, monthsRemaining, horizon };
}

export function dealShare(d: AppData, plan: Plan): number | null {
  return plan.terms === 'market' ? null : plan.terms === 'fixed' ? d.merger.fixedShare : plan.customShare;
}

export function toInputs(d: AppData, today: string, plan: Plan = d.plan): ProjectionInputs {
  const share = dealShare(d, plan);
  const fx = d.settings.futureFx;
  return {
    timeline: timelineOf(d, today),
    prices: { TSLA: priceOf(d, 'TSLA'), SPCX: priceOf(d, 'SPCX'), GBPUSD: priceOf(d, 'GBPUSD') },
    shares: { TSLA: heldShares(d, 'TSLA'), SPCX: heldShares(d, 'SPCX') },
    company: d.company,
    scenarios: { TSLA: findScenario(d, plan.scenarioTSLA), SPCX: findScenario(d, plan.scenarioSPCX) },
    contributions: { monthlyGbp: plan.monthlyGbp, splitSpacex: plan.splitSpacex, annualIncrease: plan.annualIncrease, lumpSums: plan.lumpSums, pause: plan.pause, stopAfter: plan.stopAfter },
    merger: { mergedSharesBn: d.merger.mergedSharesBn, terms: share === null ? { kind: 'market' } : { kind: 'fixed', spacexShare: share }, year: plan.mergerYear },
    catchUp: plan.catchUp,
    futureFx: fx.on ? { rate: fx.rate, byYear: fx.byYear } : null,
  };
}

/** Says how a fair-value scenario joins its curve, or null when that does not apply. */
export function catchUpNote(d: AppData, today: string, plan: Plan = d.plan): string | null {
  const t = timelineOf(d, today);
  if (t.mode !== 'live' || ![plan.scenarioTSLA, plan.scenarioSPCX].some((id) => findScenario(d, id).kind === 'fairValue')) return null;
  const year = resolveCatchUpYear(t, plan.catchUp);
  return year === null ? 'Never reaches fair value' : `Reaches fair value by end of ${year}`;
}

export interface CostBasis {
  costGbp: number;
  shares: number;
  valueGbp: number;
  gainGbp: number;
}

/** True cost of the purchases that have been logged, valued at today's price. */
export function costBasis(d: AppData, stock: Stock, account?: Account): CostBasis {
  const used = d.purchases.filter((p) => p.stock === stock && (!account || p.account === account));
  const costGbp = used.reduce((n, p) => n + (p.shares * p.priceUsd) / p.fx, 0);
  const shares = used.reduce((n, p) => n + p.shares, 0);
  const valueGbp = (shares * priceOf(d, stock)) / priceOf(d, 'GBPUSD');
  return { costGbp, shares, valueGbp, gainGbp: valueGbp - costGbp };
}
