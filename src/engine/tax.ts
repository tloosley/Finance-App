export interface TaxSettings {
  basicRate: number;
  higherRate: number;
  allowanceGbp: number;
  /** £ of the gain that falls inside the basic-rate band. */
  basicBandLeftGbp: number;
}

export interface TaxEstimate {
  gainGbp: number;
  taxableGbp: number;
  taxGbp: number;
}

/** A simple UK capital gains estimate for selling the whole taxable holding in one tax year. */
export function capitalGainsTax(valueGbp: number, costGbp: number, t: TaxSettings): TaxEstimate {
  const gainGbp = valueGbp - costGbp;
  const taxableGbp = Math.max(0, gainGbp - t.allowanceGbp);
  const basic = Math.min(taxableGbp, Math.max(0, t.basicBandLeftGbp));
  return { gainGbp, taxableGbp, taxGbp: basic * t.basicRate + (taxableGbp - basic) * t.higherRate };
}
