import { useRef, useState } from 'react';
import { readImport, type ImportResult } from '../data/importExport.ts';
import { getState, unlock, update } from '../data/store.ts';
import { useData } from './hooks.ts';
import { Button, Icon, Note, toast } from './kit.tsx';

/** Pick a file or paste text, see what would change, then apply. */
export function ImportBox({ onDone }: { onDone?: () => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const check = (raw: string) => setResult(readImport(raw, getState().data));
  const d = useData();
  const fresh = !d.ready;
  const hidden = d.settings.hideBalances;
  if (result?.ok) {
    const { next, changes, kind } = result;
    return (
      <div className="grid grid-cols-1 gap-4">
        <h2 className="text-lg font-semibold">{changes.length ? 'What will change' : 'Nothing will change'}</h2>
        {changes.length === 0 && <p>This {kind} matches what you already have.</p>}
        <dl className="divide-y divide-line">
          {changes.map((c) => (
            <div key={c.label} className="py-2">
              <dt className="font-medium">{c.label}</dt>
              <dd className="flex flex-wrap items-center gap-x-2 text-muted">
                {c.from && <span>{hidden && c.secret ? '•••••' : c.from}</span>}
                {c.from && c.to && <><Icon name="next" size={16} /><span className="sr-only">changes to</span></>}
                {c.to && <span className="min-w-0 font-medium text-ink wrap-anywhere">{hidden && c.secret ? '•••••' : c.to}</span>}
              </dd>
            </div>
          ))}
        </dl>
        {kind === 'backup' && <Note kind="warn">Restoring a backup replaces everything in the app now.</Note>}
        <div className="flex flex-wrap gap-2">
          <Button kind="main" onClick={() => { unlock(); update(() => ({ ...next, ready: true }), fresh ? undefined : 'Import'); setResult(null); setText(''); toast(kind === 'setup' ? 'Setup imported' : 'Backup restored', !fresh); onDone?.(); }}>{kind === 'setup' ? 'Import setup' : 'Restore backup'}</Button>
          <Button onClick={() => setResult(null)}>Cancel</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4">
      <input ref={file} type="file" accept=".json,application/json,text/plain" className="sr-only" aria-label="Setup or backup file" tabIndex={-1}
        onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) check(f.size > 5_000_000 ? '' : await f.text()); }} />
      <Button kind="main" onClick={() => file.current?.click()}>Choose file</Button>
      <div>
        <label htmlFor="paste" className="mb-1 block text-sm font-medium">Or paste the text of the file</label>
        <textarea id="paste" rows={4} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} autoCapitalize="off" autoCorrect="off" className="w-full rounded-lg border border-control bg-surface p-3" />
      </div>
      <Button disabled={!text.trim()} onClick={() => check(text)}>Check pasted text</Button>
      {result && !result.ok && <div role="alert"><Note kind="warn">{result.error}</Note></div>}
    </div>
  );
}
