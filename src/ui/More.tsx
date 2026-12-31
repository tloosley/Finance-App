import { useState } from 'react';
import { firstYear, monthsToYearEnd } from '../engine/index.ts';
import { applyQuotes, daysBetween, fetchFeed, fetchFx, PRICE_KEYS, STALE_DAYS, type PriceKey } from '../data/prices.ts';
import { demoData } from '../data/defaults.ts';
import { makeBackup } from '../data/importExport.ts';
import { heldShares, sharesIn, timelineOf } from '../data/select.ts';
import { LIMITS, type Account } from '../data/schema.ts';
import { flush, getState, unlock, unreadable, update } from '../data/store.ts';
import { DISCLAIMER, MoneyControls, Page, termsName } from './common.tsx';
import { date, month, number, percent, price } from './format.ts';
import { setPlan, setSettings, useData, useMoney, useRun, useToday } from './hooks.ts';
import { InstallSteps, isInstalled } from './FirstRun.tsx';
import { ImportBox } from './Import.tsx';
import { UpdateCheck } from './UpdateCheck.tsx';
import { Button, Detail, download, LinkRow, NameField, Note, NumberField, Panel, Segmented, SelectField, Sheet, SliderField, TextField, toast, Toggle } from './kit.tsx';

declare const __VERSION__: string;
export const BACK: [string, string] = ['#/more', 'More'];
export const FEED_URL = `${import.meta.env.BASE_URL}prices.json`;
export const ACCOUNTS: { value: Account; label: string }[] = [{ value: 'isa', label: 'ISA' }, { value: 'invest', label: 'Invest' }, { value: 'unassigned', label: 'No account set' }];

export function More() {
  const d = useData();
  const m = useMoney();
  return (
    <Page title="More">
      <Panel title="Your portfolio">
        <ul className="divide-y divide-line">
          <LinkRow href="#/more/holdings" title="Holdings" detail={`${m.qty(number(heldShares(d, 'TSLA')))} TSLA, ${m.qty(number(heldShares(d, 'SPCX')))} SPCX`} />
          <LinkRow href="#/more/purchases" title="Purchases" detail={d.purchases.length ? `${d.purchases.length} logged` : 'Log what you buy for a true cost'} />
          <LinkRow href="#/more/snapshots" title="Snapshots" detail="Actual value against your projection" />
          <LinkRow href="#/more/tax" title="Tax estimate" detail={d.settings.tax.on ? 'On, for the Invest account' : 'Off'} />
        </ul>
      </Panel>
      <Panel title="Assumptions">
        <ul className="divide-y divide-line">
          <LinkRow href="#/more/contributions" title="Contributions" detail={`${m.full(d.plan.monthlyGbp)} a month, ${percent(d.plan.splitSpacex, 0)} to SpaceX`} />
          <LinkRow href="#/more/prices" title="Prices" detail={`TSLA ${price((d.prices.TSLA.manual ?? d.prices.TSLA).value)}, SPCX ${price((d.prices.SPCX.manual ?? d.prices.SPCX).value)}`} />
          <LinkRow href="#/more/merger" title="Merger terms and company shares" detail={termsName(d)} />
          <LinkRow href="#/more/options" title="Inflation, currency and catch-up" detail={d.settings.inflation.on || d.settings.futureFx.on ? 'Some options are on' : 'Standard'} />
        </ul>
      </Panel>
      <Panel title="App">
        <ul className="divide-y divide-line">
          <LinkRow href="#/more/settings" title="Settings" detail={d.settings.mode === 'live' ? 'Live mode' : 'Spreadsheet mode'} />
          <LinkRow href="#/more/backup" title="Backup and import" detail="Move or protect your data" />
          <LinkRow href="#/more/how" title="How this works" />
        </ul>
      </Panel>
      <div className="grid gap-2 px-4 sm:px-0">
        <p className="font-medium">Version {__VERSION__}</p>
        <UpdateCheck />
        <p className="text-sm text-muted">{DISCLAIMER}</p>
      </div>
    </Page>
  );
}

export function Holdings() {
  const d = useData();
  const m = useMoney();
  const set = (stock: 'TSLA' | 'SPCX', account: Account, n: number) =>
    // The box shows the total; purchases already logged stay as they are.
    update((x) => ({ ...x, demo: false, holdings: { ...x.holdings, [stock]: { ...x.holdings[stock], [account]: Math.max(0, n - (sharesIn(x, stock, account) - x.holdings[stock][account])) } } }), 'Holdings', `h-${stock}-${account}`);
  return (
    <Page title="Holdings" back={BACK}>
      {(['TSLA', 'SPCX'] as const).map((stock) => (
        <Panel key={stock} title={stock}>
          <div className="grid grid-cols-1 gap-4">
            {ACCOUNTS.map((a) => {
              const logged = sharesIn(d, stock, a.value) - d.holdings[stock][a.value];
              return <NumberField key={a.value} label={a.label} suffix="shares" masked={m.hidden} min={logged} value={sharesIn(d, stock, a.value)} onChange={(n) => set(stock, a.value, n)} hint={logged > 0 ? `Includes ${m.qty(number(logged))} from logged purchases` : undefined} />;
            })}
            <p className="flex justify-between border-t border-line pt-3 font-semibold"><span>Total</span><span>{m.qty(number(heldShares(d, stock), 8))}</span></p>
          </div>
        </Panel>
      ))}
    </Page>
  );
}

export function Contributions() {
  const d = useData();
  const today = useToday();
  const m = useMoney();
  const { nominal } = useRun();
  const p = d.plan;
  const next = nextMonth(today);
  const [adding, setAdding] = useState(false);
  return (
    <Page title="Contributions" back={BACK}>
      <Panel><div className="grid grid-cols-1 gap-4"><MoneyControls /></div></Panel>
      <Panel title="Changes over time">
        <div className="grid grid-cols-1 gap-5">
          <SliderField label="Yearly increase" suffix="%" scale={100} digits={2} min={-0.5} max={1} sliderMin={0} sliderMax={0.15} step={0.005} value={p.annualIncrease} onChange={(annualIncrease) => setPlan({ annualIncrease }, 'Yearly increase', 'inc')} />
          <p className="-mt-3 text-sm text-muted">Applied each January after {nominal.rows[1]!.column.year}.</p>
          <Toggle label="Pause contributions" on={p.pause !== null} onChange={(on) => setPlan({ pause: on ? { from: next, to: next } : null }, 'Pause')} />
          {p.pause && (
            <div className="grid grid-cols-2 gap-3">
              <TextField type="month" label="From" value={p.pause.from} onChange={(from) => valid(from) && setPlan({ pause: { from, to: p.pause!.to < from ? from : p.pause!.to } }, 'Pause', 'pause')} />
              <TextField type="month" label="Until the end of" value={p.pause.to} onChange={(to) => valid(to) && setPlan({ pause: { from: p.pause!.from > to ? to : p.pause!.from, to } }, 'Pause', 'pause')} />
            </div>
          )}
          <Toggle label="Stop on a date" on={p.stopAfter !== null} onChange={(on) => setPlan({ stopAfter: on ? `${Number(today.slice(0, 4)) + 5}-12` : null }, 'Stop date')} />
          {p.stopAfter && <TextField type="month" label="Last contribution" value={p.stopAfter} onChange={(v) => valid(v) && setPlan({ stopAfter: v }, 'Stop date', 'stop')} />}
        </div>
      </Panel>
      <Panel title="Lump sums">
        <ul className="divide-y divide-line">
          {p.lumpSums.map((l, i) => {
            const used = d.settings.mode === 'spreadsheet' ? l.month > `2026-${String(12 - d.settings.monthsRemaining).padStart(2, '0')}` : l.month >= next;
            return (
              <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 py-1">
                <span>{m.full(l.amountGbp)} in {month(l.month)}{!used && <span className="block text-sm text-muted">Already passed, so not counted</span>}</span>
                <Button kind="quiet" aria-label={`Remove ${month(l.month)} lump sum`} onClick={() => { setPlan({ lumpSums: p.lumpSums.filter((_, j) => j !== i) }, 'Remove lump sum'); toast('Lump sum removed', true); }}>Remove</Button>
              </li>
            );
          })}
        </ul>
        {p.lumpSums.length === 0 && <p className="mb-3 text-muted">None yet. Each one is split between the stocks like a monthly payment.</p>}
        {p.lumpSums.length >= LIMITS.lumpSums ? <Note>That is the most you can add. Remove one to add another.</Note> : <Button className="mt-2" onClick={() => setAdding(true)}>Add lump sum</Button>}
      </Panel>
      <Panel title="What you will pay in">
        <dl>{nominal.rows.slice(1).map((r) => <Detail key={r.column.year} label={String(r.column.year)}>{m.full(r.contributedGbp)}</Detail>)}</dl>
      </Panel>
      {adding && <LumpSheet first={next} onClose={() => setAdding(false)} />}
    </Page>
  );
}
const valid = (ym: string) => /^20\d{2}-(0[1-9]|1[0-2])$/.test(ym);
const nextMonth = (iso: string) => { const [y, m] = iso.split('-').map(Number) as [number, number]; return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };

function LumpSheet({ first, onClose }: { first: string; onClose: () => void }) {
  const [when, setWhen] = useState(first);
  const [amountGbp, setAmount] = useState(1000);
  return (
    <Sheet title="Add lump sum" onClose={onClose}>
      <form className="grid grid-cols-1 gap-4" onSubmit={(e) => { e.preventDefault(); if (!valid(when)) return; setPlan({ lumpSums: [...getState().data.plan.lumpSums, { month: when, amountGbp }].sort((a, b) => a.month.localeCompare(b.month)) }, 'Add lump sum'); onClose(); toast('Lump sum added', true); }}>
        <NumberField label="Amount" prefix="£" max={1e8} value={amountGbp} onChange={setAmount} />
        <TextField type="month" label="Month" value={when} onChange={setWhen} />
        <Button kind="main" type="submit" disabled={!valid(when)}>Add lump sum</Button>
      </form>
    </Sheet>
  );
}

const PRICE_NAMES: Record<PriceKey, string> = { TSLA: 'Tesla (TSLA)', SPCX: 'SpaceX (SPCX)', GBPUSD: 'Dollars to the pound (GBPUSD)' };
const SOURCES = { demo: 'Demo price', import: 'From your setup', feed: 'Fetched', manual: 'Manual' };

export function Prices() {
  const d = useData();
  const today = useToday();
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    setBusy(true);
    const [feed, fx] = await Promise.all([fetchFeed(FEED_URL), fetchFx()]);
    setBusy(false);
    const before = getState().data;
    update((x) => applyQuotes(applyQuotes(x, feed ?? {}, today), fx ?? {}, today));
    toast(!feed && !fx ? 'Could not fetch prices. Your saved ones still work.' : getState().data === before ? 'You already have the latest prices' : 'Prices updated');
  };
  return (
    <Page title="Prices" back={BACK} action={<Button disabled={busy} onClick={refresh}>{busy ? 'Fetching…' : 'Refresh'}</Button>}>
      {PRICE_KEYS.map((key) => {
        const slot = d.prices[key];
        const used = slot.manual ?? slot;
        const old = daysBetween(used.date, today) > STALE_DAYS;
        const fx = key === 'GBPUSD';
        return (
          <Panel key={key} title={PRICE_NAMES[key]}>
            <NumberField label={slot.manual ? 'Manual price in use' : 'Price in use'} prefix={fx ? undefined : '$'} min={0.0001} max={fx ? 100 : 1e6} digits={6} value={used.value}
              onChange={(value) => update((x) => ({ ...x, prices: { ...x.prices, [key]: { ...x.prices[key], manual: { value, date: today } } } }), 'Manual price', `price-${key}`)} />
            <div className="mt-2 flex min-h-11 flex-wrap items-center justify-between gap-2">
              <span className="text-sm">{slot.manual && <strong className="mr-2 rounded bg-accent-soft px-2 py-1">Manual</strong>}{slot.manual ? `Set ${date(used.date)}` : `${SOURCES[slot.source]}, ${date(used.date)}`}</span>
              {slot.manual && <Button onClick={() => { update((x) => ({ ...x, prices: { ...x.prices, [key]: { ...x.prices[key], manual: null } } }), 'Reset price'); toast(`Back to ${number(slot.value, 6)} from ${date(slot.date)}`, true); }}>Use {number(slot.value, 6)} instead</Button>}
            </div>
            {old && <Note kind="warn">This price is {daysBetween(used.date, today)} days old.</Note>}
          </Panel>
        );
      })}
      <div className="px-4 sm:px-0"><Note>Share prices are updated on weekdays after the US market closes. Type over any price to use your own.</Note></div>
    </Page>
  );
}

export function MergerTerms() {
  const d = useData();
  const c = d.company;
  const setC = (x: Partial<typeof c>, k: string) => update((y) => ({ ...y, company: { ...y.company, ...x } }), 'Company shares', k);
  return (
    <Page title="Merger terms and company shares" back={BACK}>
      <Panel title="Merger">
        <div className="grid grid-cols-1 gap-4">
          <Segmented label="Deal terms" value={d.plan.terms} onChange={(terms) => setPlan({ terms }, 'Merger terms')} options={[{ value: 'market', label: 'Market ratio' }, { value: 'fixed', label: 'Set deal' }, { value: 'custom', label: 'Custom' }]} />
          <p className="text-sm text-muted">In use: {termsName(d)}.</p>
          <NameField label="Name of the set deal" value={d.merger.fixedName} onChange={(fixedName) => update((x) => ({ ...x, merger: { ...x.merger, fixedName } }), 'Deal name', 'mn')} />
          <NumberField label="Set deal: SpaceX holders get" suffix="%" scale={100} digits={4} min={0.01} max={0.99} value={d.merger.fixedShare} onChange={(fixedShare) => update((x) => ({ ...x, merger: { ...x.merger, fixedShare } }), 'Deal share', 'ms')} />
          <NumberField label="Merged company shares" suffix="bn" min={1e-6} max={1e4} value={d.merger.mergedSharesBn} onChange={(mergedSharesBn) => update((x) => ({ ...x, merger: { ...x.merger, mergedSharesBn } }), 'Merged shares', 'mm')} hint="Only sets the scale of the merged share price, not your value" />
          <a href="#/compare/merger" className="inline-flex min-h-11 items-center font-medium text-accent">Open the merger explorer</a>
        </div>
      </Panel>
      <Panel title="Company shares, fully diluted">
        <div className="grid grid-cols-1 gap-4">
          <NumberField label="SpaceX" suffix="bn" min={1e-6} max={1e4} value={c.spacexSharesBn} onChange={(spacexSharesBn) => setC({ spacexSharesBn }, 'cs')} />
          <NumberField label="Tesla" suffix="bn" min={1e-6} max={1e4} value={c.teslaSharesBn} onChange={(teslaSharesBn) => setC({ teslaSharesBn }, 'ct')} />
          <NumberField label="Tesla shares per CEO-award tranche" suffix="bn" max={100} digits={9} value={c.sharesPerTrancheBn} onChange={(sharesPerTrancheBn) => setC({ sharesPerTrancheBn }, 'cr')} />
          <TextField type="date" label="Date of these counts" value={c.asOf} onChange={(asOf) => /^20\d{2}-\d{2}-\d{2}$/.test(asOf) && setC({ asOf }, 'cd')} hint="Dilution carries on from this date as time passes" />
          <NumberField label="Year dilution is counted from" whole min={2020} max={2100} value={c.baseYear} onChange={(baseYear) => setC({ baseYear }, 'cb')} />
          {Number(c.asOf.slice(0, 4)) !== c.baseYear && <Note kind="warn">Your counts are from {c.asOf.slice(0, 4)}, but dilution is counted from {c.baseYear}. If you updated the counts, change this year too, or some dilution is counted twice.</Note>}
        </div>
      </Panel>
    </Page>
  );
}

export function Options() {
  const d = useData();
  const today = useToday();
  const s = d.settings;
  const c = d.plan.catchUp;
  const t = timelineOf(d, today);
  const years = Array.from({ length: 11 }, (_, i) => 2026 + i).filter((y) => monthsToYearEnd(t, y) > 0);
  const chosen = c.kind === 'year' ? (years.includes(c.year) ? String(c.year) : 'default') : c.kind;
  const thisYear = Number(today.slice(0, 4));
  const fxYears = Array.from({ length: Math.max(1, s.horizon - firstYear(t) + 1) }, (_, i) => String(firstYear(t) + i));
  return (
    <Page title="Inflation, currency and catch-up" back={BACK}>
      <Panel title="Today's money">
        <Toggle label="Show results in today's money" hint="Removes inflation from every £ figure" on={s.inflation.on} onChange={(on) => setSettings({ inflation: { ...s.inflation, on } }, "Today's money")} />
        <NumberField label="Inflation, per year" suffix="%" scale={100} digits={3} min={-0.2} max={1} value={s.inflation.rate} onChange={(rate) => setSettings({ inflation: { ...s.inflation, rate } }, 'Inflation', 'inf')} />
      </Panel>
      <Panel title="A different future exchange rate">
        <Toggle label="Use a future GBPUSD rate" hint="Off keeps today's rate for every year" on={s.futureFx.on} onChange={(on) => setSettings({ futureFx: { ...s.futureFx, on } }, 'Future exchange rate')} />
        <div className="grid grid-cols-2 gap-3">
          <NumberField label="Future rate" min={0.1} max={10} digits={5} value={s.futureFx.rate} onChange={(rate) => setSettings({ futureFx: { ...s.futureFx, rate } }, 'Future exchange rate', 'ffx')} />
          <SelectField label="Reached by end of" value={String(s.futureFx.byYear)} options={(fxYears.includes(String(s.futureFx.byYear)) ? fxYears : [String(s.futureFx.byYear), ...fxYears].sort()).map((y) => ({ value: y, label: y }))} onChange={(y) => setSettings({ futureFx: { ...s.futureFx, byYear: Number(y) } }, 'Future exchange rate')} />
        </div>
        <p className="mt-2 text-sm text-muted">A higher rate means a stronger pound, so US shares are worth fewer pounds.</p>
      </Panel>
      <Panel title="When fair-value scenarios catch up">
        <p className="mb-3">Scenarios built from company values say what each company should be worth, not how the price gets there. In live mode, choose when the share price reaches that curve.</p>
        <SelectField label="Reaches fair value" value={chosen} onChange={(v) => setPlan({ catchUp: v === 'default' ? { kind: 'default' } : v === 'never' ? { kind: 'never', growth: 0.07 } : { kind: 'year', year: Number(v) } }, 'Catch-up date')}
          options={[{ value: 'default', label: `End of next year (${thisYear + 1})` }, ...years.map((y) => ({ value: String(y), label: `End of ${y}` })), { value: 'never', label: 'Never catches up' }]} />
        {c.kind === 'never' && <div className="mt-4"><NumberField label="Growth instead, per year" suffix="%" scale={100} digits={3} min={-0.95} max={10} value={c.growth} onChange={(growth) => setPlan({ catchUp: { kind: 'never', growth } }, 'Growth without catch-up', 'never')} /></div>}
        {s.mode === 'spreadsheet' && <div className="mt-3"><Note>Spreadsheet mode ignores this. It always reaches fair value by the end of 2026.</Note></div>}
      </Panel>
    </Page>
  );
}

export function Settings() {
  const d = useData();
  const today = useToday();
  const s = d.settings;
  const first = firstYear(timelineOf(d, today));
  return (
    <Page title="Settings" back={BACK}>
      <Panel title="Dates">
        <div className="grid grid-cols-1 gap-4">
          <Segmented label="Mode" value={s.mode} onChange={(mode) => setSettings({ mode }, 'Mode')} options={[{ value: 'live', label: 'Live' }, { value: 'spreadsheet', label: 'Spreadsheet' }]} />
          <Note>{s.mode === 'live' ? 'Works from today’s date. Years, monthly payments and scenario dates move on by themselves.' : 'Follows the original workbook exactly, as if it were still late 2026. It does not move with the date.'}</Note>
          {s.mode === 'spreadsheet' && <NumberField label="Months of contributions left in 2026" whole max={12} value={s.monthsRemaining} onChange={(monthsRemaining) => setSettings({ monthsRemaining }, 'Months left', 'mr')} hint="2 in the workbook" />}
          <SelectField label="Project up to" value={String(Math.max(first, s.horizon))} onChange={(y) => setSettings({ horizon: Number(y) }, 'Last year')} options={Array.from({ length: Math.max(1, 2046 - first + 1) }, (_, i) => ({ value: String(first + i), label: `End of ${first + i}` }))} />
        </div>
      </Panel>
      <Panel title="Display">
        <Segmented label="Theme" value={s.theme} onChange={(theme) => setSettings({ theme })} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        <Toggle label="Red screen mode" hint="For when your phone has a red colour filter on. Uses only black, white and grey, with stronger outlines and patterned lines" on={s.redScreen} onChange={(redScreen) => setSettings({ redScreen })} />
        <Toggle label="Hide balances" hint="Covers £ and $ amounts and share counts" on={s.hideBalances} onChange={(hideBalances) => setSettings({ hideBalances })} />
      </Panel>
      {!isInstalled() && <Panel title="Install"><InstallSteps /></Panel>}
    </Page>
  );
}

const BACKED_UP = 'trading-projections:last-backup';
const stored = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };

export function Backup() {
  const d = useData();
  const today = useToday();
  const [last, setLast] = useState(() => stored(BACKED_UP));
  const [erasing, setErasing] = useState(false);
  const damaged = unreadable();
  const done = () => { try { localStorage.setItem(BACKED_UP, today); } catch { /* only a reminder */ } setLast(today); };
  return (
    <Page title="Backup and import" back={BACK}>
      <Panel title="Back up">
        <p className="mb-3">Your data is only on this device. Deleting the app, or clearing browser data, deletes it. Keep a backup somewhere safe.</p>
        <p className="mb-3 text-sm text-muted">{last ? `Last backup: ${date(last)}` : 'No backup yet'}</p>
        <div className="flex flex-wrap gap-2">
          <Button kind="main" onClick={async () => {
            const text = makeBackup(getState().data, today);
            const file = new File([text], `trading-projections-${today}.json`, { type: 'application/json' });
            // A Home Screen app on iPhone saves files through the share sheet.
            if (isInstalled() && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) { if ((e as Error).name === 'AbortError') return; download(file.name, file); } } else download(file.name, file);
            done(); toast('Backup saved');
          }}>Save backup</Button>
          <Button onClick={async () => { try { await navigator.clipboard.writeText(makeBackup(getState().data, today)); done(); toast('Backup copied'); } catch { toast('Could not copy. Save the file instead.'); } }}>Copy as text</Button>
        </div>
        <p className="mt-3 text-sm text-muted">The file contains your balances and is not encrypted.</p>
      </Panel>
      <Panel title="Import a setup or restore a backup"><ImportBox /></Panel>
      {damaged && <Panel title="Unreadable data"><p className="mb-3">The app once found saved data it could not read, and kept a copy.</p><Button onClick={() => download('trading-projections-unreadable.json', damaged)}>Download the copy</Button></Panel>}
      <Panel title="Start again">
        <p className="mb-3">Removes your holdings, plans, purchases, snapshots and scenario changes{d.demo ? '' : ' from this device'}.</p>
        <Button kind="danger" onClick={() => setErasing(true)}>Reset everything</Button>
      </Panel>
      {erasing && (
        <Sheet title="Reset everything?" onClose={() => setErasing(false)}>
          <p className="mb-5">You can undo this until you close the app. After that, only a backup can bring it back.</p>
          <div className="grid grid-cols-1 gap-2">
            <Button kind="danger" onClick={() => { unlock(); update((x) => ({ ...demoData(), settings: { ...demoData().settings, theme: x.settings.theme, redScreen: x.settings.redScreen }, prices: x.prices, ready: true }), 'Reset everything'); flush(); setErasing(false); toast('Reset to the demo', true); }}>Reset everything</Button>
            <Button onClick={() => setErasing(false)}>Keep my data</Button>
          </div>
        </Sheet>
      )}
    </Page>
  );
}

const H = ({ children }: { children: string }) => <h2 className="mt-5 mb-1 text-lg font-semibold first:mt-0">{children}</h2>;

export function How() {
  return (
    <Page title="How this works" back={BACK}>
      <Panel>
        <div className="max-w-[65ch] [&_p]:mb-2">
          <H>What it does</H>
          <p>It works out what your Tesla and SpaceX shares would be worth if a scenario came true. It does not predict which scenario will.</p>
          <H>Scenario prices</H>
          <p>Driver scenarios set a price at a few anchor years: revenue × net margin ÷ company shares × P/E. Company value scenarios divide a value for the whole company by today's share count. Between anchors, prices move by the same percentage each month.</p>
          <H>What you buy</H>
          <p>Each period's contributions are converted to dollars at today's rate, split between the stocks, and spent at the average of the period's opening and closing prices. There are no fees, currency costs or tax.</p>
          <H>Paid in and gain</H>
          <p>Paid in is the value of your shares today plus every contribution since. So "gain" means change from today, not profit on what the shares cost you. For that, log your purchases: the app then shows an actual gain.</p>
          <H>The merger view</H>
          <p>This is a what-if. Both holdings become shares in one company worth the two added together. At the market ratio nobody gains or loses on the day. Any other split moves value from one set of shareholders to the other.</p>
          <H>Live and spreadsheet modes</H>
          <p>Live mode counts from today, so each month the first period gets shorter and anchors that have passed are dropped. In December, the first year shown is the next one. Company share counts keep growing on their original timeline from the date they were recorded. Spreadsheet mode repeats the original workbook exactly.</p>
          <H>Catching up with fair value</H>
          <p>The workbook moves company value scenarios to their fair value by the end of 2026, which can be a very large jump. Live mode moves there steadily by a date you choose.</p>
          <H>Warnings</H>
          <p>A warning appears when a price needs a company worth $10 trillion or more, growth of 40% a year or more, or falls of 20% a year or more. These limits are judgement calls. They mark assumptions worth a second look.</p>
          <H>Your data</H>
          <p>Everything stays on this device. The app downloads prices, and nothing you enter is sent anywhere.</p>
        </div>
      </Panel>
      <p className="px-4 text-sm text-muted sm:px-0">{DISCLAIMER}</p>
    </Page>
  );
}
