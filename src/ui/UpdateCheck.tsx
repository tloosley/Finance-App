import { useState } from 'react';
import { Button } from './kit.tsx';

/** Tells the update bar to show itself again, for example after "Later". */
export const SHOW_UPDATE = 'trading-projections:show-update';

type Found = 'ready' | 'latest' | 'offline' | 'unavailable' | 'failed';
const MESSAGES: Record<Found, string> = {
  ready: 'A new version is ready. Tap Update at the top of the screen.',
  latest: 'You have the latest version.',
  offline: 'You are offline. Connect, then check again.',
  unavailable: 'This browser cannot check. Close the app and open it again.',
  failed: 'Could not check. Try again in a few minutes.',
};

async function look(): Promise<Found> {
  if (!navigator.onLine) return 'offline';
  const r = await navigator.serviceWorker?.getRegistration();
  if (!r) return 'unavailable';
  await r.update();
  const next = r.installing;
  // Wait for a new version to finish downloading before offering it.
  if (next) await new Promise<void>((done) => {
    const settled = () => { if (next.state !== 'installing') done(); };
    next.addEventListener('statechange', settled);
    settled();
  });
  if (next?.state === 'redundant') return 'failed';
  return r.waiting ? 'ready' : 'latest';
}

export function UpdateCheck() {
  const [state, setState] = useState<Found | 'checking' | null>(null);
  const check = async () => {
    setState('checking');
    const found = await look().catch((): Found => 'failed');
    if (found === 'ready') window.dispatchEvent(new Event(SHOW_UPDATE));
    setState(found);
  };
  return (
    <div className="grid justify-items-start gap-2">
      <Button disabled={state === 'checking'} onClick={() => void check()}>Check for updates</Button>
      <p role="status" className="text-sm text-muted">{state === null ? '' : state === 'checking' ? 'Checking…' : MESSAGES[state]}</p>
    </div>
  );
}
