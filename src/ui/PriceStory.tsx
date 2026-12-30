import { useState } from 'react';
import { explainPrice, type PricePoint, type Row, type Stock } from '../engine/index.ts';
import { findScenario } from '../data/select.ts';
import { number, price, signedPercent, trillions } from './format.ts';
import { useData, useRun } from './hooks.ts';
import { Button, Detail, Icon, Sheet } from './kit.tsx';
import { Working } from './Scenarios.tsx';

const COMPANY = { TSLA: 'Tesla', SPCX: 'SpaceX' } as const;
export type PriceOf = Stock | 'merged';

/** A share price that opens how the scenario reaches it. */
export const PriceButton = ({ value, label, onClick }: { value: number; label: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} aria-label={`${price(value)}. ${label}`} className="-my-2.5 inline-flex min-h-11 min-w-11 items-center justify-end gap-0.5 text-accent underline decoration-1 underline-offset-4">
    {price(value)}<Icon name="next" size={16} />
  </button>
);

export function PriceSheet({ row, of, onClose }: { row: Row; of: PriceOf; onClose: () => void }) {
  const [show, setShow] = useState<PriceOf>(of);
  const year = row.column.year!;
  const what = show === 'merged' ? 'Merged' : show;
  return (
    <Sheet key={show} title={`${what} share price, end of ${year}`} onClose={onClose}>
      {show === 'merged' ? <MergedStory row={row} open={setShow} /> : <StockStory row={row} stock={show} back={of === 'merged' ? () => setShow('merged') : undefined} />}
    </Sheet>
  );
}

function MergedStory({ row, open }: { row: Row; open: (s: Stock) => void }) {
  const value = (s: Stock) => (row.price[s] * row.companySharesBn[s]) / 1000;
  const total = value('TSLA') + value('SPCX');
  return (
    <div className="grid grid-cols-1 gap-4">
      <p>The scenario values each company, and the total is shared between all the merged shares.</p>
      <dl className="rounded-lg bg-sunken p-3">
        <Detail label="Tesla would be worth">{trillions(value('TSLA'))}</Detail>
        <Detail label="SpaceX would be worth">{trillions(value('SPCX'))}</Detail>
        <Detail label="Together">{trillions(total)}</Detail>
        <Detail label="Merged shares by then">{number((total * 1000) / row.merged.price!, 3)}bn</Detail>
        <Detail label="Merged share price" strong>{price(row.merged.price!)}</Detail>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => open('TSLA')}>Tesla's price</Button>
        <Button onClick={() => open('SPCX')}>SpaceX's price</Button>
      </div>
    </div>
  );
}

function StockStory({ row, stock, back }: { row: Row; stock: Stock; back?: () => void }) {
  const d = useData();
  const { input } = useRun();
  const year = row.column.year!;
  const story = explainPrice(input, stock, year);
  const s = findScenario(d, stock === 'TSLA' ? d.plan.scenarioTSLA : d.plan.scenarioSPCX);
  const at = (p: PricePoint) => `${price(p.price)} ${p.year === null ? 'today' : `at the end of ${p.year}`}`;
  const anchor = story.working?.year;
  const steady = `${signedPercent(story.rate)} a year`;
  return (
    <div className="grid grid-cols-1 gap-4">
      <div>
        <p className="text-3xl font-bold">{price(story.price)}</p>
        <p className="text-muted">{s.name}</p>
      </div>
      {s.kind === 'growth' ? (
        <p>{price(story.from.price)} today, growing at a steady {steady}.</p>
      ) : story.kind === 'between' ? (
        <p>The scenario does not set a price for {year}. It moves steadily from {at(story.from)} to {at(story.to!)}, which is {steady}.</p>
      ) : story.kind === 'after' ? (
        <p>{story.from.year === null ? `From ${at(story.from)}, the price grows` : `The scenario's last price is ${at(story.from)}. After that it grows`} at {steady}.</p>
      ) : s.kind === 'drivers' ? (
        <p>The scenario sets this price from its own figures for {year}.</p>
      ) : (
        <p>The price reaches the scenario's value for the whole company.</p>
      )}
      {story.company && (
        <dl className="rounded-lg bg-sunken p-3">
          <Detail label={`${COMPANY[stock]} would be worth`}>{trillions(story.company.valueBn / 1000)}</Detail>
          <Detail label="Company shares">{number(story.company.sharesBn, 3)}bn</Detail>
          <Detail label="Price" strong>{price(story.price)}</Detail>
        </dl>
      )}
      {story.working && <Working w={story.working} company={COMPANY[stock]} />}
      <div className="flex flex-wrap gap-2">
        {back && <Button onClick={back}>Back to merged price</Button>}
        <a href={`#/scenarios/${encodeURIComponent(s.id)}${anchor ? `/${anchor}` : ''}`} className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-control px-4 py-2 font-semibold">Open {s.name}<Icon name="next" size={18} /></a>
      </div>
    </div>
  );
}
