const whole = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });

const sign = (n: number) => (n < 0 ? '−' : '');

export function money(n: number, symbol = '£'): string {
  const r = Math.round(n);
  return `${sign(r)}${symbol}${whole.format(Math.abs(r))}`;
}

/** Share prices keep pence or cents until they are large. */
export function price(n: number, symbol = '$'): string {
  const digits = Math.abs(n) < 1000 ? 2 : 0;
  return `${sign(n)}${symbol}${Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** £171k, £1.24m, £2.1bn. */
export function short(n: number, symbol = '£'): string {
  const a = Math.abs(n);
  const f = (x: number, unit: string) => {
    const digits = x >= 100 ? 0 : x >= 10 ? 1 : 2;
    return `${sign(n)}${symbol}${Number(x.toFixed(digits))}${unit}`;
  };
  if (a >= 999_500_000) return f(a / 1e9, 'bn');
  if (a >= 999_500) return f(a / 1e6, 'm');
  if (a >= 1000) return `${sign(n)}${symbol}${a >= 10_000 ? Math.round(a / 1000) : Number((a / 1000).toFixed(1))}k`;
  return `${sign(n)}${symbol}${Math.round(a)}`;
}

export const number = (n: number, max = 4, min = 0): string => n.toLocaleString('en-GB', { maximumFractionDigits: max, minimumFractionDigits: min }).replace('-', '−');
export const percent = (fraction: number, digits = 1): string => `${number(fraction * 100, digits)}%`;
export const signedPercent = (fraction: number, digits = 1): string => (fraction > 0 ? '+' : '') + percent(fraction, digits);
/** Gain as a share of what was paid in, or a dash when nothing was. */
export const gainPercent = (gain: number, paidIn: number): string => (paidIn > 0 ? signedPercent(gain / paidIn, 0) : '–');
export const signed = (text: string, n: number): string => (Math.round(n) > 0 ? `+${text}` : text);

export function trillions(tn: number): string {
  return tn >= 1 ? `$${number(tn, tn >= 100 ? 0 : 2)}tn` : `$${number(tn * 1000, 0)}bn`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 29 Dec 2026 */
export function date(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]} ${y}`;
}
export function month(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${y}`;
}
export const isoToday = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
