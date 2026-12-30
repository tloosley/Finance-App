export type Stock = 'TSLA' | 'SPCX';
export const STOCKS: readonly Stock[] = ['TSLA', 'SPCX'];

interface ScenarioBase {
  id: string;
  name: string;
  origin: 'builtin' | 'imported' | 'user';
  description?: string;
  notes?: Record<string, string>;
}

/** Price built from revenue, margin, share count and P/E at each anchor year. */
export interface DriverScenario extends ScenarioBase {
  kind: 'drivers';
  anchorYears: number[];
  spacex: {
    revenueBn: number[];
    netMargin: number[];
    forwardPE: number[];
    dilutionEarly: number;
    dilutionLate: number;
  };
  tesla: {
    revenueBn: number[];
    netMargin: number[];
    forwardPE: number[];
    dilution: number;
    tranches: number[];
  };
  /** Years that use the higher SpaceX dilution rate. */
  earlyDilutionYears: number;
  growthAfter: number;
}

/** Whole-company fair values divided by today's share count. */
export interface FairValueScenario extends ScenarioBase {
  kind: 'fairValue';
  anchorYears: number[];
  spacexBn: number[];
  teslaBn: number[];
  /** Shown for information but not selectable. */
  referenceOnly?: boolean;
}

/** Constant annual growth from today's price. */
export interface GrowthScenario extends ScenarioBase {
  kind: 'growth';
  tslaGrowth: number;
  spcxGrowth: number;
}

export type Scenario = DriverScenario | FairValueScenario | GrowthScenario;

export interface CompanyInputs {
  spacexSharesBn: number;
  teslaSharesBn: number;
  sharesPerTrancheBn: number;
  /** Date the share counts refer to, YYYY-MM-DD. */
  asOf: string;
  /** Year that dilution is counted from (2026 in the workbook). */
  baseYear: number;
}

export type DealTerms = { kind: 'market' } | { kind: 'fixed'; spacexShare: number };

export type CatchUp =
  | { kind: 'default' }
  | { kind: 'year'; year: number }
  | { kind: 'never'; growth: number };

export type TimelineInput =
  | { mode: 'spreadsheet'; monthsRemaining: number; horizon: number }
  | { mode: 'live'; today: string; horizon: number };

export interface Contributions {
  monthlyGbp: number;
  splitSpacex: number;
  /** Applied every January after the first projected year-end. */
  annualIncrease?: number;
  /** Month is YYYY-MM. */
  lumpSums?: { month: string; amountGbp: number }[];
  /** Inclusive months, YYYY-MM. */
  pause?: { from: string; to: string } | null;
  /** Last month with a contribution, YYYY-MM. */
  stopAfter?: string | null;
}

export interface ProjectionInputs {
  timeline: TimelineInput;
  prices: { TSLA: number; SPCX: number; GBPUSD: number };
  shares: { TSLA: number; SPCX: number };
  company: CompanyInputs;
  scenarios: { TSLA: Scenario; SPCX: Scenario };
  contributions: Contributions;
  merger: { mergedSharesBn: number; terms: DealTerms; year?: number | null };
  catchUp?: CatchUp;
  /** Alternative GBPUSD reached at the end of `byYear`; null keeps today's rate. */
  futureFx?: { rate: number; byYear: number } | null;
}

export interface Column {
  /** null is today. */
  year: number | null;
  months: number;
  /** Months of contributions in the period that ends here. */
  periodMonths: number;
}

export interface Row {
  column: Column;
  fx: number;
  contributedGbp: number;
  price: { TSLA: number; SPCX: number };
  companySharesBn: { TSLA: number; SPCX: number };
  shares: { TSLA: number; SPCX: number };
  valueUsd: { TSLA: number; SPCX: number };
  valueGbp: { TSLA: number; SPCX: number };
  totalUsd: number;
  totalGbp: number;
  paidInGbp: number;
  gainGbp: number;
  merged: {
    /** False before the chosen merger date, when both stocks are still held. */
    active: boolean;
    price: number | null;
    shares: number | null;
    valueUsd: number;
    valueGbp: number;
    gainGbp: number;
  };
}

export interface MergerResult {
  spacexShare: number;
  perTSLA: number;
  perSPCX: number;
  /** Null when the merger comes after the last projected year. */
  completionIndex: number | null;
  separateValueGbp: number;
  mergedValueGbp: number;
  /** Gain or loss on completion day caused only by the deal terms. */
  dayOneGbp: number;
}

export interface Projection {
  rows: Row[];
  merger: MergerResult;
}
