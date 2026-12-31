import { Component, useEffect, useRef, type JSX, type ReactNode } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { makeBackup } from '../data/importExport.ts';
import { applyQuotes, fetchFeed } from '../data/prices.ts';
import { dismissProblem, flush, getState, redo, undo, unreadable, update, useStore } from '../data/store.ts';
import { BlendPage, BreakEvenPage, Diversified, Goal, MergerExplorer, Sensitivity, Weights } from './Analysis.tsx';
import { Compare, Plans } from './Compare.tsx';
import { FirstRun } from './FirstRun.tsx';
import { isoToday } from './format.ts';
import { Home } from './Home.tsx';
import { setSettings, useDark, useData, useRoute } from './hooks.ts';
import { Button, cx, download, Icon, IconButton, toast, Toasts, type IconName } from './kit.tsx';
import { Backup, Contributions, FEED_URL, Holdings, How, MergerTerms, More, Options, Prices, Settings } from './More.tsx';
import { Projections } from './Projections.tsx';
import { ScenarioEditor, Scenarios } from './Scenarios.tsx';
import { Purchases, Snapshots, Tax } from './Tracking.tsx';
import { SHOW_UPDATE } from './UpdateCheck.tsx';

const TABS: { id: string; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'projections', label: 'Projections', icon: 'projections' },
  { id: 'compare', label: 'Compare', icon: 'compare' },
  { id: 'scenarios', label: 'Scenarios', icon: 'scenarios' },
  { id: 'more', label: 'More', icon: 'more' },
];

const PAGES: Record<string, JSX.Element> = {
  home: <Home />, projections: <Projections />, compare: <Compare />, scenarios: <Scenarios />, more: <More />,
  'compare/plans': <Plans />, 'compare/goal': <Goal />, 'compare/blend': <BlendPage />, 'compare/sensitivity': <Sensitivity />, 'compare/breakeven': <BreakEvenPage />,
  'compare/diversified': <Diversified />, 'compare/merger': <MergerExplorer />, 'compare/weights': <Weights />,
  'more/holdings': <Holdings />, 'more/purchases': <Purchases />, 'more/snapshots': <Snapshots />, 'more/tax': <Tax />, 'more/contributions': <Contributions />,
  'more/prices': <Prices />, 'more/merger': <MergerTerms />, 'more/options': <Options />, 'more/settings': <Settings />, 'more/backup': <Backup />, 'more/how': <How />,
};

export function App() {
  const data = useData();
  const route = useRoute();
  const dark = useDark();
  const red = data.settings.redScreen;
  const path = route.join('/') || 'home';
  const main = useRef<HTMLElement>(null);
  const seen = useRef(path);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', red ? (dark ? '#000000' : '#ffffff') : dark ? '#0f1716' : '#eef2f1');
    document.documentElement.toggleAttribute('data-red', red);
  }, [dark, red]);

  useEffect(() => {
    if (seen.current === path) return;
    seen.current = path;
    window.scrollTo(0, 0);
    const h1 = main.current?.querySelector('h1');
    h1?.focus({ preventScroll: true });
    document.title = `${h1?.textContent ?? 'Home'}, Trading Projections`;
  }, [path]);

  // Prices: once at the start, then when the app is reopened after an hour or more.
  useEffect(() => {
    let next = 0;
    const get = async () => {
      if (document.visibilityState !== 'visible' || Date.now() < next) return;
      next = Date.now() + 3_600_000;
      const quotes = await fetchFeed(FEED_URL);
      if (quotes) update((d) => applyQuotes(d, quotes, isoToday()));
      // Try again soon after a failure, rather than an hour later.
      else next = Date.now() + 30_000;
    };
    void get();
    document.addEventListener('visibilitychange', get);
    window.addEventListener('online', get);
    return () => { document.removeEventListener('visibilitychange', get); window.removeEventListener('online', get); };
  }, []);

  if (!data.ready) return <><Problem /><FirstRun /><Toasts /><UpdateBar /></>;
  const page = (key: string) => (Object.hasOwn(PAGES, key) ? PAGES[key] : undefined);
  const editing = route[0] === 'scenarios' && route[1];
  // An address that does not exist shows the main screen of its tab, or Home.
  const tab = TABS.some((t) => t.id === route[0]) ? route[0]! : 'home';
  const screen = page(path) ?? page(tab)!;
  return (
    <div className="lg:grid lg:grid-cols-[13rem_1fr]">
      <a href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }} className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-surface focus:p-3">Skip to content</a>
      <div className="mx-auto w-full max-w-2xl pt-[env(safe-area-inset-top)] pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 lg:order-2 lg:max-w-3xl lg:pb-12">
        <Bar />
        <Problem />
        <main ref={main} id="main" tabIndex={-1} className="outline-none">
          <Catch key={path}>{editing ? <ScenarioEditor key={path} id={editing} year={Number(route[2])} /> : screen}</Catch>
        </main>
      </div>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:sticky lg:top-0 lg:order-1 lg:h-dvh lg:border-t-0 lg:border-r lg:p-4">
        <p className="mb-4 hidden px-3 pt-2 text-lg font-bold lg:block">Trading Projections</p>
        <ul className="mx-auto grid max-w-2xl grid-cols-5 lg:grid-cols-1 lg:gap-1">
          {TABS.map((t) => {
            const on = tab === t.id;
            return (
              <li key={t.id}>
                <a href={`#/${t.id}`} aria-current={on ? 'page' : undefined} className={cx('flex min-h-14 flex-col items-center justify-center gap-0.5 text-[min(0.75rem,3.3vw)] lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-lg lg:px-3 lg:text-base', on ? 'font-bold text-accent lg:bg-accent-soft' : 'text-muted')}>
                  <Icon name={t.icon} size={22} /><span className="max-w-full truncate">{t.label}</span>
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <Toasts />
      <UpdateBar />
    </div>
  );
}

/** Keeps the menu and a way out if a screen fails. Moving to another screen clears it. */
class Catch extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="grid grid-cols-1 gap-4 px-4 pt-4 sm:px-0">
        <h1 tabIndex={-1} className="text-2xl font-bold">This screen could not be shown</h1>
        <p>Your data is still saved. Try another screen, or undo your last change. You can also save a backup.</p>
        <div className="flex flex-wrap gap-2">
          <Button kind="main" onClick={() => window.location.reload()}>Reload the app</Button>
          <Button onClick={() => download(`trading-projections-${isoToday()}.json`, makeBackup(getState().data, isoToday()))}>Save backup</Button>
        </div>
      </div>
    );
  }
}

function Bar() {
  const d = useData();
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const hidden = d.settings.hideBalances;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 px-4 py-1 sm:px-0">
      {d.demo ? <a href="#/more/backup" className="flex min-h-11 items-center rounded text-sm font-medium text-accent underline underline-offset-4">Demo portfolio. Import yours</a> : <span className="text-sm text-muted">{d.settings.mode === 'live' ? 'Live mode' : 'Spreadsheet mode'}</span>}
      <div className="-mr-2 flex">
        <IconButton name="undo" label="Undo" disabled={!canUndo} onClick={() => { const l = undo(); if (l) toast(`Undone: ${l.toLowerCase()}`); }} />
        <IconButton name="redo" label="Redo" disabled={!canRedo} onClick={() => { const l = redo(); if (l) toast(`Redone: ${l.toLowerCase()}`); }} />
        <IconButton name={hidden ? 'eyeOff' : 'eye'} label={hidden ? 'Show balances' : 'Hide balances'} aria-pressed={hidden} onClick={() => setSettings({ hideBalances: !hidden })} />
      </div>
    </div>
  );
}

function Problem() {
  const problem = useStore((s) => s.problem);
  if (!problem) return null;
  const lost = unreadable();
  return <div role="alert" className="mx-4 mt-2 mb-3 flex items-center gap-2 rounded-lg bg-warn-bg p-3 text-warn-ink sm:mx-0"><Icon name="warn" /><div className="min-w-0 flex-1"><p>{problem}</p>{lost && problem.startsWith('Your saved data') && <button type="button" className="min-h-11 font-semibold underline" onClick={() => download('trading-projections-unreadable.json', lost)}>Download the copy</button>}</div><IconButton name="close" label="Dismiss" onClick={dismissProblem} /></div>;
}

/** Waits for a tap, and saves first, so an update never interrupts or loses anything. */
function UpdateBar() {
  const { needRefresh: [ready, setReady], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_, r) {
      if (!r) return;
      const check = () => { if (document.visibilityState === 'visible' && navigator.onLine) r.update().catch(() => {}); };
      document.addEventListener('visibilitychange', check);
      setInterval(check, 3_600_000);
    },
  });
  useEffect(() => {
    const show = () => setReady(true);
    window.addEventListener(SHOW_UPDATE, show);
    return () => window.removeEventListener(SHOW_UPDATE, show);
  }, [setReady]);
  if (!ready) return null;
  return (
    <div role="alert" className="fixed inset-x-0 top-[env(safe-area-inset-top)] z-40 mx-auto flex max-w-md items-center gap-2 bg-ink p-2 pl-4 text-bg sm:top-3 sm:rounded-lg">
      <p className="flex-1">Update available. Your data is kept.</p>
      <Button className="border-0" onClick={() => {
        flush();
        // Reload once the new version takes over. The library only does this for updates it noticed itself.
        navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
        void updateServiceWorker(true);
      }}>Update</Button>
      <button type="button" className="min-h-11 px-2 underline" onClick={() => setReady(false)}>Later</button>
    </div>
  );
}
