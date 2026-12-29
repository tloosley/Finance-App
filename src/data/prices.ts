import * as v from 'valibot';
import type { AppData } from './schema.ts';

export type PriceKey = 'TSLA' | 'SPCX' | 'GBPUSD';
export const PRICE_KEYS: readonly PriceKey[] = ['TSLA', 'SPCX', 'GBPUSD'];
export const STALE_DAYS = 4;

const Quote = v.object({ value: v.pipe(v.number(), v.finite(), v.gtValue(0)), date: v.pipe(v.string(), v.isoDate()) });
const Feed = v.object({ TSLA: v.nullish(Quote), SPCX: v.nullish(Quote), GBPUSD: v.nullish(Quote) });
export type Quotes = Partial<Record<PriceKey, { value: number; date: string } | null | undefined>>;

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Takes each quote only if it is as new as the stored one. A manual price stays in charge until it is reset. */
export function applyQuotes(d: AppData, quotes: Quotes, today: string): AppData {
  let changed = false;
  const prices = { ...d.prices };
  for (const key of PRICE_KEYS) {
    const q = quotes[key];
    const now = prices[key];
    if (!q || q.date < now.date || q.date > today || (q.value === now.value && q.date === now.date)) continue;
    prices[key] = { ...now, value: q.value, date: q.date, source: 'feed' };
    changed = true;
  }
  return changed ? { ...d, prices } : d;
}

/** Returns null on any failure; the app carries on with the prices it has. */
export async function fetchFeed(url: string): Promise<Quotes | null> {
  try {
    const r = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const parsed = v.safeParse(Feed, await r.json());
    return parsed.success ? parsed.output : null;
  } catch {
    return null;
  }
}

export async function fetchFx(): Promise<Quotes | null> {
  try {
    const r = await fetch('https://api.frankfurter.dev/v1/latest?base=GBP&symbols=USD', { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const body = (await r.json()) as { date?: unknown; rates?: { USD?: unknown } };
    const parsed = v.safeParse(Quote, { value: body.rates?.USD, date: body.date });
    return parsed.success && parsed.output.value > 0.5 && parsed.output.value < 3 ? { GBPUSD: parsed.output } : null;
  } catch {
    return null;
  }
}
