import { describe, expect, it } from 'vitest';
import { parseNasdaq, parseYahoo, reject } from './fetch-prices.mjs';

const today = '2026-12-29';
const last = { value: 100, date: '2026-12-28' };
const q = (value, date = today) => ({ value, date });

describe('price validation', () => {
  it('accepts a normal move', () => expect(reject('TSLA', q(105), last, today)).toBeNull());
  it.each([[undefined], [q(0)], [q(-1)], [q(NaN)], [q('105')], [q(105, null)], [q(105, '2027-01-02')], [q(105, '2026-12-01')], [q(1e6)], [q(150)]])('rejects %o', (x) => expect(reject('TSLA', x, last, today)).toBeTruthy());
  it('accepts a big move only when a second source agrees', () => {
    expect(reject('TSLA', q(150), last, today, q(151))).toBeNull();
    expect(reject('TSLA', q(150), last, today, q(101))).toBeTruthy();
  });
  it('holds a price that looks like a stock split, unless told to accept it', () => {
    for (const x of [20, 33.4, 50.5, 300]) expect(reject('TSLA', q(x), last, today, q(x))).toMatch(/split/);
    expect(reject('TSLA', q(20), last, today, q(20), true)).toBeNull();
  });
});

describe('sources', () => {
  const yahoo = (meta) => ({ chart: { result: [{ meta: { symbol: 'SPCX', currency: 'USD', regularMarketPrice: 100, regularMarketTime: Date.UTC(2026, 11, 28, 21) / 1000, ...meta } }] } });
  it('reads the right company', () => expect(parseYahoo(yahoo({ longName: 'Space Exploration Technologies Corp.' }), 'SPCX')).toEqual({ value: 100, date: '2026-12-28' }));
  it('refuses another security with the same ticker', () => {
    expect(() => parseYahoo(yahoo({ longName: 'A SPAC Fund ETF' }), 'SPCX')).toThrow(/not the expected/);
    expect(() => parseYahoo({ chart: { result: null } }, 'SPCX')).toThrow();
  });
  it('reads Nasdaq', () => expect(parseNasdaq({ data: { symbol: 'TSLA', companyName: 'Tesla, Inc. Common Stock', primaryData: { lastSalePrice: '$1,234.50', lastTradeTimestamp: 'Closed at Dec 28, 2026 4:00 PM ET' } } }, 'TSLA')).toEqual({ value: 1234.5, date: '2026-12-28' }));
});
