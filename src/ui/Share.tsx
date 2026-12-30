import { useEffect, useRef, useState } from 'react';
import { gainOf, valueOf } from '../engine/index.ts';
import { DISCLAIMER, scenarioNames } from './common.tsx';
import { date, money, short, gainPercent } from './format.ts';
import { useData, useFocusYear, useRun, useToday } from './hooks.ts';
import { Button, download, Sheet, toast, Toggle } from './kit.tsx';

const W = 1080;
const H = 1080;

export function ShareSheet({ onClose }: { onClose: () => void }) {
  const d = useData();
  const today = useToday();
  const { shown } = useRun();
  const [year] = useFocusYear();
  const [amounts, setAmounts] = useState(false);
  const ref = useRef<HTMLCanvasElement>(null);
  const view = d.plan.view;

  useEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    // The image is for other people, so it keeps the normal colours in red screen mode.
    const root = document.documentElement;
    root.removeAttribute('data-red');
    const css = getComputedStyle(root);
    const colors = Object.fromEntries(['--surface', '--muted', '--ink', '--line', '--s0', '--s1', '--s2'].map((n) => [n, css.getPropertyValue(n).trim()]));
    root.toggleAttribute('data-red', d.settings.redScreen);
    const v = (n: string) => colors[n]!;
    const font = (size: number, weight = 400) => { c.font = `${weight} ${size}px 'Hanken Grotesk', system-ui, sans-serif`; };
    const values = shown.rows.map((r) => valueOf(r, view));
    const paid = shown.rows.map((r) => r.paidInGbp);
    const months = shown.rows.map((r) => r.column.months);
    const at = shown.rows.findIndex((r) => r.column.year === year);
    const row = shown.rows[at]!;
    c.fillStyle = v('--surface'); c.fillRect(0, 0, W, H);
    c.fillStyle = v('--muted'); font(36); c.fillText(`By the end of ${year}${d.settings.inflation.on ? ", in today's money" : ''}`, 72, 118);
    c.fillStyle = v('--ink'); font(120, 700);
    // Without amounts, show growth against what was paid in, which gives away no balance.
    c.fillText(amounts ? money(valueOf(row, view)) : gainPercent(gainOf(row, view), row.paidInGbp), 66, 240);
    c.fillStyle = v('--muted'); font(36);
    c.fillText(amounts ? `${money(row.paidInGbp)} paid in` : 'against what was paid in', 72, 300);
    const [x0, x1, y0, y1] = [72, W - 72, 820, 380];
    const max = Math.max(...values, ...paid) * 1.05;
    const X = (i: number) => x0 + ((x1 - x0) * months[i]!) / months.at(-1)!;
    const Y = (n: number) => y0 - ((y0 - y1) * n) / max;
    c.strokeStyle = v('--line'); c.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      const n = (max / 4) * i;
      c.beginPath(); c.moveTo(x0, Y(n)); c.lineTo(x1, Y(n)); c.stroke();
      if (amounts && i) { c.fillStyle = v('--muted'); font(26); c.fillText(short(n), x0, Y(n) - 10); }
    }
    const draw = (vals: number[], color: string, dash: number[]) => {
      c.beginPath(); vals.forEach((n, i) => (i ? c.lineTo(X(i), Y(n)) : c.moveTo(X(i), Y(n))));
      c.strokeStyle = color; c.lineWidth = 6; c.lineJoin = 'round'; c.setLineDash(dash); c.stroke(); c.setLineDash([]);
    };
    draw(paid, v('--s0'), [16, 12]);
    const color = v(view === 'merged' ? '--s2' : '--s1');
    draw(values, color, []);
    c.beginPath(); c.arc(X(at), Y(values[at]!), 13, 0, 7); c.fillStyle = color; c.fill(); c.lineWidth = 5; c.strokeStyle = v('--surface'); c.stroke();
    c.fillStyle = v('--muted'); font(28);
    c.fillText('Today', x0, y0 + 42);
    c.textAlign = 'right'; c.fillText(String(shown.rows.at(-1)!.column.year), x1, y0 + 42); c.textAlign = 'left';
    c.fillStyle = v('--ink'); font(32, 600); fit(c, `${scenarioNames(d)}${view === 'merged' ? ', if merged' : ''}`, 72, 926, W - 144);
    c.fillStyle = v('--muted'); font(28); fit(c, `${d.settings.mode === 'live' ? 'Live' : 'Spreadsheet'} mode, ${date(today)}`, 72, 974, W - 144); fit(c, DISCLAIMER, 72, 1018, W - 144);
  }, [d, shown, year, amounts, view, today]);

  const send = () => ref.current?.toBlob(async (blob) => {
    if (!blob) return;
    const file = new File([blob], 'projection.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return onClose(); } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    download('projection.png', blob);
    toast('Image saved');
    onClose();
  });
  return (
    <Sheet title="Share image" onClose={onClose}>
      <canvas ref={ref} width={W} height={H} role="img" aria-label="Preview of the image to share" className="w-full rounded-lg border border-line" />
      <Toggle label="Include £ amounts" hint="Off shows percentages only" on={amounts} onChange={setAmounts} />
      <Button kind="main" className="mt-2 w-full" onClick={send}>Share image</Button>
    </Sheet>
  );
}

function fit(c: CanvasRenderingContext2D, text: string, x: number, y: number, max: number) {
  let t = text;
  while (c.measureText(t).width > max && t.length > 4) t = `${t.slice(0, -2).trimEnd()}…`;
  c.fillText(t, x, y);
}
