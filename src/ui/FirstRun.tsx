import { useState } from 'react';
import { demoData } from '../data/defaults.ts';
import { update } from '../data/store.ts';
import { DISCLAIMER } from './common.tsx';
import { go, useData } from './hooks.ts';
import { ImportBox } from './Import.tsx';
import { Button, cx, Icon, Note, NumberField, SliderField } from './kit.tsx';

export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

type Step = 'install' | 'choose' | 'import' | 'manual';

export function FirstRun() {
  const [step, setStep] = useState<Step>(isInstalled() ? 'choose' : 'install');
  const n = step === 'install' ? 1 : step === 'choose' ? 2 : 3;
  return (
    <main className="mx-auto min-h-dvh max-w-lg px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-10">
      <div className="flex min-h-11 items-center justify-between">
        {n > 1 ? <button type="button" className="-ml-1.5 inline-flex min-h-11 items-center text-accent" onClick={() => setStep(n === 3 ? 'choose' : 'install')}><Icon name="back" size={20} />Back</button> : <span className="font-semibold">Trading Projections</span>}
        <p className="text-sm text-muted">Step {n} of 3</p>
      </div>
      <div className="mt-1 mb-7 flex gap-1" aria-hidden="true">{[1, 2, 3].map((k) => <span key={k} className={cx('h-1 flex-1 rounded-full', k <= n ? 'bg-accent' : 'bg-line')} />)}</div>
      {step === 'install' && <Install next={() => setStep('choose')} />}
      {step === 'choose' && <Choose pick={setStep} />}
      {step === 'import' && <><h1 className="mb-2 text-3xl font-bold tracking-tight">Import your setup</h1><p className="mb-6 text-muted">Choose the my-setup.json file. You will see what it changes before anything is saved.</p><ImportBox onDone={() => { go('home'); }} /></>}
      {step === 'manual' && <Manual />}
    </main>
  );
}

export const InstallSteps = () => isApple() ? (
  <ol className="list-decimal space-y-2 pl-5">
    <li>Open this page in Safari.</li>
    <li>Tap the Share button, then <strong>Add to Home Screen</strong>.</li>
    <li>Open <strong>Projections</strong> from your Home Screen and carry on there.</li>
  </ol>
) : (
  <ol className="list-decimal space-y-2 pl-5">
    <li>Open your browser's menu.</li>
    <li>Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
    <li>Open <strong>Projections</strong> from your Home screen and carry on there.</li>
  </ol>
);

function Install({ next }: { next: () => void }) {
  return (
    <>
      <h1 className="mb-3 text-3xl leading-tight font-bold tracking-tight">Install the app before you add your data</h1>
      <p className="mb-6">{isApple() ? 'On iPhone and iPad, the Home Screen app keeps its own storage. Anything you enter in Safari may not appear there.' : 'Installing it gives you a full-screen app that works offline.'}</p>
      <InstallSteps />
      <Button kind="main" className="mt-8 w-full" onClick={next}>Carry on in the browser</Button>
      <p className="mt-6 text-sm text-muted">Everything you enter stays on this device. There is no account and no tracking.</p>
    </>
  );
}

function Choose({ pick }: { pick: (s: Step) => void }) {
  const option = (title: string, detail: string, onClick: () => void) => (
    <li><button type="button" onClick={onClick} className="flex min-h-20 w-full items-center justify-between gap-4 py-4 text-left"><span><span className="block text-lg font-semibold">{title}</span><span className="text-muted">{detail}</span></span><Icon name="next" className="text-accent" /></button></li>
  );
  return (
    <>
      <h1 className="mb-4 text-3xl font-bold tracking-tight">How do you want to start?</h1>
      <ul className="divide-y divide-line border-y border-line">
        {option('Import my setup', 'Use a setup or backup file', () => pick('import'))}
        {option('Enter my holdings', 'Type in your shares and monthly amount', () => pick('manual'))}
        {option('Explore the demo', 'A made-up portfolio with round numbers', () => { go('home'); update((d) => ({ ...demoData(), prices: d.prices, settings: d.settings, ready: true })); })}
      </ul>
      <p className="mt-6 text-sm text-muted">{DISCLAIMER}</p>
    </>
  );
}

function Manual() {
  const d = useData();
  const [tsla, setTsla] = useState(0);
  const [spcx, setSpcx] = useState(0);
  const [monthlyGbp, setMonthly] = useState(d.plan.monthlyGbp);
  const [splitSpacex, setSplit] = useState(0.5);
  const start = () => {
    go('home');
    update((x) => ({ ...x, ready: true, demo: false, holdings: { TSLA: { isa: 0, invest: 0, unassigned: tsla }, SPCX: { isa: 0, invest: 0, unassigned: spcx } }, plan: { ...x.plan, monthlyGbp, splitSpacex } }));
  };
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold tracking-tight">Enter your holdings</h1>
      <form className="grid grid-cols-1 gap-5" onSubmit={(e) => { e.preventDefault(); start(); }}>
        <NumberField label="TSLA shares you own" value={tsla} onChange={setTsla} />
        <NumberField label="SPCX shares you own" value={spcx} onChange={setSpcx} />
        <NumberField label="Amount you invest each month" prefix="£" max={1e6} value={monthlyGbp} onChange={setMonthly} />
        <SliderField label="Split to SpaceX" suffix="%" scale={100} min={0} max={1} step={0.05} digits={2} value={splitSpacex} onChange={setSplit} ends={['All Tesla', 'All SpaceX']} />
        <Note>You can put shares into an ISA or Invest account later.</Note>
        <Button kind="main" type="submit">See my projection</Button>
      </form>
    </>
  );
}
