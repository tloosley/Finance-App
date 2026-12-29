import type { CompanyInputs, DriverScenario } from '../engine/index.ts';

const shared = { kind: 'drivers', origin: 'builtin', anchorYears: [2029, 2031, 2033, 2036], earlyDilutionYears: 4 } as const;

/** The three "Claude" scenarios. Notes that quoted third-party model figures are left out. */
export const BUILTIN_SCENARIOS: readonly DriverScenario[] = [
  {
    ...shared,
    anchorYears: [...shared.anchorYears],
    id: 'claude-bear',
    name: 'Claude: Bear',
    description: 'AI compute glut, Starlink price war, Optimus and robotaxi slip',
    spacex: { revenueBn: [130, 180, 230, 300], netMargin: [0.12, 0.14, 0.15, 0.15], forwardPE: [35, 28, 24, 22], dilutionEarly: 0.04, dilutionLate: 0.02 },
    tesla: { revenueBn: [130, 160, 200, 250], netMargin: [0.07, 0.08, 0.09, 0.1], forwardPE: [45, 35, 28, 22], dilution: 0.007, tranches: [0, 0, 0, 0] },
    growthAfter: 0.03,
    notes: {
      'spacex.revenueBn': "Below Street 2030 (about $181bn); 2029 compute contracts not renewed at today's pricing",
      'spacex.netMargin': 'Compute becomes a commodity rental business',
      'spacex.forwardPE': 'De-rated to infrastructure multiples',
      'spacex.dilutionEarly': 'More equity issued to fund capex',
      'tesla.revenueBn': 'Car volumes roughly flat; little robotaxi or Optimus revenue',
      'tesla.netMargin': 'Margins stay compressed',
      'tesla.forwardPE': 'Valued as automaker plus energy',
      'tesla.tranches': 'No market-cap milestones',
      growthAfter: 'Mature-company growth',
    },
  },
  {
    ...shared,
    anchorYears: [...shared.anchorYears],
    id: 'claude-base',
    name: 'Claude: Base',
    description: 'Central case, between Street consensus and Goldman Sachs',
    spacex: { revenueBn: [240, 330, 420, 555], netMargin: [0.2, 0.215, 0.22, 0.23], forwardPE: [55, 42, 35, 28], dilutionEarly: 0.03, dilutionLate: 0.015 },
    tesla: { revenueBn: [175, 230, 300, 415], netMargin: [0.12, 0.14, 0.155, 0.17], forwardPE: [80, 55, 42, 30], dilution: 0.007, tranches: [0, 0, 0, 1] },
    growthAfter: 0.07,
    notes: {
      'spacex.revenueBn': 'Street 2030 about $181bn; Goldman about $470bn; management goal $1tn',
      'spacex.netMargin': 'About a 20% haircut to Street-implied margins',
      'spacex.forwardPE': 'Compresses as growth slows from about 40% to about 10%',
      'spacex.dilutionEarly': 'Consensus 2026 free cash flow about -$51bn, so equity funding',
      'tesla.revenueBn': 'Street 2026 about $103bn, 2027 about $118bn, 2028 about $140bn; then energy, robotaxi, early Optimus',
      'tesla.netMargin': 'Software and energy mix; prior peak about 15%',
      'tesla.forwardPE': 'About 150x 2027 EPS today; compresses as earnings arrive',
      'tesla.dilution': 'Stock comp',
      'tesla.tranches': 'First tranche ($2tn) by 2036',
      growthAfter: 'Roughly earnings growth at a 30x P/E',
    },
  },
  {
    ...shared,
    anchorYears: [...shared.anchorYears],
    id: 'claude-full-execution',
    name: 'Claude: Full execution',
    description: 'Management targets met on time: SpaceX $1tn revenue in 2030, Tesla CEO-award milestones',
    spacex: { revenueBn: [1000, 1300, 1650, 2350], netMargin: [0.25, 0.27, 0.28, 0.28], forwardPE: [45, 38, 32, 28], dilutionEarly: 0.03, dilutionLate: 0.015 },
    tesla: { revenueBn: [260, 520, 900, 1500], netMargin: [0.16, 0.2, 0.22, 0.23], forwardPE: [75, 50, 38, 28], dilution: 0.007, tranches: [3, 7, 11, 12] },
    growthAfter: 0.09,
    notes: {
      'spacex.revenueBn': "$1tn in 2030 (Q2 2026 call), then about 13% a year toward Morgan Stanley's $3.4tn by 2040",
      'spacex.netMargin': 'Street-implied margins achieved',
      'spacex.forwardPE': 'Still compresses as the company scales',
      'tesla.revenueBn': 'Optimus ramps from 2027; robotaxi scales; about $400bn EBITDA by 2035',
      'tesla.netMargin': 'Software and robot-fleet margins',
      'tesla.tranches': 'Milestones met at $3tn, $5tn, $7.5tn and $8.5tn+',
      growthAfter: 'Continued above-market growth',
    },
  },
];

/** Rounded public stand-ins. Importing a setup replaces them. */
export const DEMO_COMPANY: CompanyInputs = {
  spacexSharesBn: 13,
  teslaSharesBn: 3.5,
  sharesPerTrancheBn: 0.035,
  asOf: '2026-10-20',
  baseYear: 2026,
};
