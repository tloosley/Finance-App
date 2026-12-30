// Fetches closing prices into public/prices.json. Runs in the scheduled workflow.
//   node scripts/fetch-prices.mjs          update the file
//   node scripts/fetch-prices.mjs --check  report what each source returns, change nothing
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const FILE = new URL('../public/prices.json', import.meta.url);
const AGENT = { 'user-agent': 'Mozilla/5.0 (compatible; price-check)', accept: 'application/json' };

export const RULES = {
  // `name` guards against a ticker that belongs to a different security.
  TSLA: { min: 5, max: 10_000, jump: 0.35, name: /tesla/i },
  SPCX: { min: 1, max: 10_000, jump: 0.35, name: /space\s*x|space exploration/i },
  GBPUSD: { min: 0.8, max: 2.2, jump: 0.1 },
};

const day = (ms, timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));

export function parseYahoo(body, key) {
  const m = body?.chart?.result?.[0]?.meta;
  if (!m) throw new Error('no result');
  if (key !== 'GBPUSD') {
    if (m.symbol !== key) throw new Error(`returned ${m.symbol}`);
    if (m.currency !== 'USD') throw new Error(`currency ${m.currency}`);
    const name = `${m.longName ?? ''} ${m.shortName ?? ''}`;
    if (!RULES[key].name.test(name)) throw new Error(`is "${name.trim() || 'unnamed'}", not the expected company`);
  }
  return { value: m.regularMarketPrice, date: day(m.regularMarketTime * 1000, key === 'GBPUSD' ? 'UTC' : 'America/New_York') };
}

export function parseNasdaq(body, key) {
  const d = body?.data;
  if (!d?.primaryData) throw new Error('no result');
  if (d.symbol !== key) throw new Error(`returned ${d.symbol}`);
  if (!RULES[key].name.test(d.companyName ?? '')) throw new Error(`is "${d.companyName}", not the expected company`);
  const when = /([A-Z][a-z]{2} \d{1,2}, \d{4})/.exec(d.primaryData.lastTradeTimestamp ?? '');
  if (!when) throw new Error('no trade date');
  return { value: Number(String(d.primaryData.lastSalePrice).replace(/[$,]/g, '')), date: day(Date.parse(`${when[1]} 12:00 UTC`), 'UTC') };
}

export const parseFrankfurter = (body) => ({ value: body?.rates?.USD, date: body?.date });

/** Returns a reason to reject a quote, or null. `second` is another source, used to confirm a big move. */
export function reject(key, quote, last, today, second, acceptLarge = false) {
  const r = RULES[key];
  if (typeof quote?.value !== 'number' || !Number.isFinite(quote.value) || quote.value <= 0) return 'missing or zero';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(quote.date ?? '')) return 'no date';
  if (quote.date > today) return `dated in the future (${quote.date})`;
  if (quote.value < r.min || quote.value > r.max) return `${quote.value} is outside ${r.min} to ${r.max}`;
  if (last && quote.date < last.date) return `older than the saved price (${quote.date})`;
  if (last && Math.abs(quote.value / last.value - 1) > r.jump) {
    if (acceptLarge) return null;
    // Both sources agree after a stock split, but share counts in the app would still be the old ones.
    const ratio = key === 'GBPUSD' ? 0 : Math.max(quote.value / last.value, last.value / quote.value);
    const whole = Array.from({ length: 49 }, (_, i) => i + 2).find((n) => Math.abs(ratio / n - 1) < 0.04);
    if (whole) return `${quote.value} looks like a ${whole}-for-1 stock split from ${last.value}. If it is real, run the workflow by hand with "Accept large price moves", and update your shares in the app`;
    const agrees = second && Math.abs(quote.value / second.value - 1) < 0.02;
    if (!agrees) return `moved more than ${r.jump * 100}% from ${last.value} and no second source confirms it`;
  }
  return null;
}

async function get(url) {
  const r = await fetch(url, { headers: AGENT, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
const yahoo = (key) => ['Yahoo Finance', async () => parseYahoo(await get(`https://query1.finance.yahoo.com/v8/finance/chart/${key === 'GBPUSD' ? 'GBPUSD=X' : key}?interval=1d&range=5d`), key)];
const nasdaq = (key) => ['Nasdaq', async () => parseNasdaq(await get(`https://api.nasdaq.com/api/quote/${key}/info?assetclass=stocks`), key)];
const frankfurter = ['Frankfurter (ECB)', async () => parseFrankfurter(await get('https://api.frankfurter.dev/v1/latest?base=GBP&symbols=USD'))];
const SOURCES = { TSLA: [yahoo('TSLA'), nasdaq('TSLA')], SPCX: [yahoo('SPCX'), nasdaq('SPCX')], GBPUSD: [frankfurter, yahoo('GBPUSD')] };

async function main() {
  const check = process.argv.includes('--check');
  const today = day(Date.now(), 'UTC');
  let saved = {};
  try { saved = JSON.parse(readFileSync(FILE, 'utf8')); } catch { /* first run */ }
  const next = { ...saved };
  const say = (kind, key, text) => console.log(process.env.GITHUB_ACTIONS ? `::${kind} title=${key}::${text}` : `${key}: ${text}`);

  for (const [key, sources] of Object.entries(SOURCES)) {
    const got = [];
    for (const [name, load] of sources) {
      try { got.push({ name, ...(await load()) }); } catch (e) { say('warning', key, `${name} ${e.message}`); }
    }
    const good = got.find((q, i) => {
      const why = reject(key, q, saved[key], today, got.find((_, j) => j !== i), process.env.ACCEPT_LARGE_MOVES === 'true');
      if (why) say('warning', key, `${q.name} rejected: ${why}`);
      return !why;
    });
    if (check) { for (const q of got) say('notice', key, `${q.name}: ${q.value} on ${q.date}`); continue; }
    if (good) { next[key] = { value: good.value, date: good.date, source: good.name }; say('notice', key, `${good.value} on ${good.date} from ${good.name}`); }
    else say('warning', key, `kept the last good price (${saved[key]?.value ?? 'none yet'})`);
  }
  if (!check) writeFileSync(FILE, `${JSON.stringify(next, null, 2)}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
