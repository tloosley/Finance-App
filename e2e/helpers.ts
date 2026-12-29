import { expect, type Page } from '@playwright/test';

export const PAGES = [
  'home', 'projections', 'compare', 'scenarios', 'scenarios/claude-base', 'more', 'compare/plans', 'compare/goal', 'compare/blend', 'compare/sensitivity', 'compare/breakeven',
  'compare/diversified', 'compare/merger', 'compare/weights', 'more/holdings', 'more/purchases', 'more/snapshots', 'more/tax', 'more/contributions', 'more/prices', 'more/merger',
  'more/options', 'more/settings', 'more/backup', 'more/how',
];

export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

export async function startDemo(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Carry on in the browser' }).click();
  await page.getByRole('button', { name: /Explore the demo/ }).click();
  await expect(page.getByTestId('projected')).toBeVisible();
}

export const open = (page: Page, path: string) => page.evaluate((p) => { window.location.hash = `#/${p}`; }, path);

/** Fictional, round numbers. */
export const SETUP = {
  format: 'trading-projections-setup', version: 1,
  holdings: { TSLA: { isa: 40, invest: 10, unassigned: 0 }, SPCX: { isa: 0, invest: 0, unassigned: 30 } },
  prices: { TSLA: 400, SPCX: 200, GBPUSD: 1.25, date: '2026-10-20' },
  company: { spacexSharesBn: 10, teslaSharesBn: 4, sharesPerTrancheBn: 0.05, asOf: '2026-10-20', baseYear: 2026 },
  merger: { mergedSharesBn: 5, fixedShare: 0.4, fixedName: 'Example deal' },
  plan: { monthlyGbp: 300, splitSpacex: 0.5, scenarioTSLA: 'example', scenarioSPCX: 'example', terms: 'fixed' },
  monthsRemaining: 2,
  scenarios: [{ kind: 'fairValue', id: 'example', name: 'Example values', origin: 'imported', anchorYears: [2026, 2036, 2046], spacexBn: [3000, 6000, 12000], teslaBn: [2000, 4000, 8000] }],
};

/** Elements that stick out of the screen, ignoring content inside a scrolling region.
 * Uses the device width: on a phone, window.innerWidth grows to fit content that is too wide. */
export const sticksOut = (page: Page) => page.evaluate((screen) => [...document.querySelectorAll('main *, nav *')].filter((e) => {
  const r = e.getBoundingClientRect();
  if (!r.width || !r.height || (r.right <= screen + 1 && r.left >= -1)) return false;
  return !e.closest('.sr-only') && !e.parentElement?.closest('[role=region]');
}).map((e) => `${e.tagName} ${(e.textContent ?? '').slice(0, 40)}`), page.viewportSize()!.width);
