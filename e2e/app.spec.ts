import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { expect, test } from '@playwright/test';
import { open, SETUP, startDemo, watchErrors } from './helpers.ts';

const projected = 'projected';

test('imports pasted text after showing the changes, and keeps it after a restart', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Carry on in the browser' }).click();
  await page.getByRole('button', { name: /Import my setup/ }).click();
  const box = page.getByLabel('Or paste the text of the file');
  await box.fill('{"oops"');
  await page.getByRole('button', { name: 'Check pasted text' }).click();
  await expect(page.getByRole('alert')).toContainText('not a valid setup');
  await box.fill(JSON.stringify(SETUP));
  await page.getByRole('button', { name: 'Check pasted text' }).click();
  await expect(page.getByText('What will change')).toBeVisible();
  await expect(page.getByText('Example values').first()).toBeVisible();
  await page.getByRole('button', { name: 'Import setup' }).click();
  // (50 × $400 + 30 × $200) ÷ 1.25
  await expect(page.getByRole('button', { name: /Today\s*£20,800/ })).toBeVisible();
  const value = await page.getByTestId(projected).textContent();
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.getByTestId(projected)).toHaveText(value!);
});

test('controls update the result, and undo puts it back', async ({ page }) => {
  await startDemo(page);
  const out = page.getByTestId(projected);
  const before = await out.textContent();
  const slider = page.getByRole('slider', { name: 'Monthly amount slider' });
  await slider.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await expect(out).not.toHaveText(before!);
  await expect(page.getByRole('textbox', { name: 'Monthly amount' })).toHaveValue('300');
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect(out).toHaveText(before!);

  await page.getByRole('textbox', { name: 'Monthly amount' }).fill('abc');
  await expect(page.getByRole('alert')).toContainText('Enter a number');
  await expect(out).toHaveText(before!);
});

test('dragging the chart changes the year, and so does the keyboard', async ({ page }) => {
  await startDemo(page);
  const year = page.getByRole('slider', { name: 'Year', exact: true });
  await expect(year).toHaveAttribute('aria-valuetext', /End of 2036/);
  await year.press('ArrowLeft');
  await expect(page.getByText('By the end of 2035')).toBeVisible();
  const chart = page.locator('figure svg.touch-pan-y');
  const b = (await chart.boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.8, b.y + 60);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.35, b.y + 60, { steps: 6 });
  await page.mouse.up();
  const dragged = Number(/End of (\d+)/.exec((await year.getAttribute('aria-valuetext'))!)![1]);
  expect(dragged).toBeLessThan(2032);
});

test('today can be chosen at the left of a chart, by tap or keyboard', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T12:00:00Z'));
  await startDemo(page);
  const year = page.getByRole('slider', { name: 'Year', exact: true });
  const box = (await year.boundingBox())!;
  await page.touchscreen.tap(box.x + 24, box.y + 24);
  await expect(page.getByText('Today, 29 Dec 2026')).toBeVisible();
  await expect(page.locator('figure').getByText('2026', { exact: true })).toBeVisible();
  const now = (await page.getByRole('button', { name: /show \$/ }).textContent())!;
  expect(now).toContain((await page.getByTestId(projected).textContent())!);
  await year.press('ArrowRight');
  await expect(page.getByText('By the end of 2027')).toBeVisible();
  await year.press('ArrowRight');
  await expect(page.getByText('By the end of 2028')).toBeVisible();
  await year.press('Home');
  await expect(page.getByText('Today, 29 Dec 2026')).toBeVisible();
  await year.press('End');
  await expect(page.getByText('By the end of 2038')).toBeVisible();

  await open(page, 'compare');
  const other = page.getByRole('slider', { name: 'Year', exact: true });
  await other.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const b = (await other.boundingBox())!;
  await page.touchscreen.tap(b.x + 24, b.y + 24);
  await expect(other).toHaveAttribute('aria-valuetext', /^Today/);

  // In October, the 2026 year-end is on the chart as well, so today is labelled Now.
  await page.clock.setFixedTime(new Date('2026-10-20T12:00:00Z'));
  await page.reload();
  await open(page, 'home');
  await expect(page.locator('figure').getByText('Now', { exact: true })).toBeVisible();
  await year.press('Home');
  await year.press('ArrowRight');
  await expect(page.getByText('By the end of 2026')).toBeVisible();
});

test('hiding balances covers amounts everywhere, and the share image has none', async ({ page }) => {
  await startDemo(page);
  await page.getByRole('button', { name: 'Hide balances' }).click();
  await expect(page.getByTestId(projected)).toHaveText('£•••••');
  for (const p of ['projections', 'compare', 'compare/plans', 'compare/diversified', 'compare/merger', 'compare/sensitivity', 'more/purchases', 'more/holdings', 'more']) {
    await open(page, p);
    await expect(page.locator('h1')).toHaveCount(1);
    expect(await page.locator('main').innerText(), p).not.toMatch(/£\d[\d,.]*\d/);
  }
  await open(page, 'home');
  await page.getByRole('button', { name: 'Share image' }).click();
  await expect(page.getByRole('switch', { name: /Include £ amounts/ })).toHaveAttribute('aria-checked', 'false');
});

test('scenario edits show their working, can be reset, copied and deleted', async ({ page }) => {
  await startDemo(page);
  await open(page, 'scenarios/claude-base');
  await page.getByLabel('Forward P/E').first().fill('160');
  await expect(page.getByText(/implies/).first()).toBeVisible();
  await expect(page.getByText(/Award tranches do not match/)).toBeVisible();
  await page.getByRole('button', { name: 'Reset to original' }).click();
  await expect(page.getByLabel('Forward P/E').first()).toHaveValue('80');
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Claude: Base copy');
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Scenarios');
  await expect(page.getByText('Claude: Base copy', { exact: true })).toHaveCount(0);
});

test('plans, purchases, snapshots and lump sums work', async ({ page }) => {
  const errors = watchErrors(page);
  await startDemo(page);
  await open(page, 'compare/plans');
  await page.getByRole('button', { name: 'Save current plan' }).click();
  await page.getByLabel('Name').fill('First plan');
  await page.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.getByText('Side by side')).toBeVisible();

  await open(page, 'more/purchases');
  await page.getByRole('button', { name: 'Log purchase' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Shares', { exact: true }).fill('5');
  await sheet.getByRole('textbox', { name: 'Price per share' }).fill('260');
  await sheet.getByRole('textbox', { name: 'GBPUSD rate' }).fill('1.3');
  await expect(sheet.getByText('£1,000.00')).toBeVisible();
  await sheet.getByRole('button', { name: 'Log purchase' }).click();
  await expect(page.getByText('Actual gain').first()).toBeVisible();
  await open(page, 'more/holdings');
  await expect(page.getByLabel('ISA').first()).toHaveValue('15');

  await open(page, 'more/snapshots');
  await page.getByRole('button', { name: 'Save today' }).click();
  await expect(page.getByText('Actual against projected')).toBeVisible();

  await open(page, 'more/contributions');
  await page.getByRole('button', { name: 'Add lump sum' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add lump sum' }).click();
  await expect(page.getByRole('button', { name: /Remove .* lump sum/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the table view switches between two stocks and merged', async ({ page }) => {
  await startDemo(page);
  await open(page, 'projections');
  await page.getByRole('radio', { name: 'Table' }).check();
  await expect(page.getByRole('columnheader', { name: 'TSLA price' })).toBeVisible();
  await page.getByRole('radio', { name: 'If merged' }).check();
  await expect(page.getByRole('columnheader', { name: 'Merged price' })).toBeVisible();
});

test('exports a CSV that matches the screen', async ({ page }) => {
  await startDemo(page);
  const value = (await page.getByTestId(projected).textContent())!;
  await open(page, 'projections');
  const wait = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const text = readFileSync(await (await wait).path(), 'utf8');
  const lines = text.replace('\uFEFF', '').split('\r\n').map((l) => l.split(','));
  const row = lines.find((l) => l[0] === '2036')!;
  expect(`£${Math.round(Number(row[lines[0]!.indexOf('Total (£)')])).toLocaleString('en-GB')}`).toBe(value);
});

test('a manual price is labelled and resets in one tap; old prices are flagged', async ({ page }) => {
  await page.route('**/prices.json', (r) => r.abort());
  await page.clock.setFixedTime(new Date('2026-12-29T12:00:00Z'));
  await startDemo(page);
  await expect(page.getByText(/now out of date/)).toBeVisible();
  await open(page, 'more/prices');
  await page.getByLabel('Price in use').first().fill('500');
  await expect(page.getByText('Manual', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Use .* instead/ }).click();
  await expect(page.getByText('Manual', { exact: true })).toHaveCount(0);
});

test('live mode rolls over from December to January', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-20T12:00:00'));
  await startDemo(page);
  await open(page, 'projections');
  await expect(page.locator('summary', { hasText: '2026' })).toHaveCount(1);
  await page.clock.setFixedTime(new Date('2026-12-31T12:00:00'));
  await page.reload();
  await expect(page.locator('summary', { hasText: '2027' })).toHaveCount(1);
  await expect(page.locator('summary', { hasText: '2026' })).toHaveCount(0);
});

test('works offline, and an update keeps data', async ({ browser }) => {
  // Serve a copy of the build, so the test can publish a "new version" of it.
  const dir = mkdtempSync(join(tmpdir(), 'tp-'));
  cpSync('dist', dir, { recursive: true });
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url!, 'http://x').pathname).replace('/Finance-App/', '') || 'index.html';
    try {
      res.setHeader('content-type', types[extname(path)] ?? 'application/octet-stream');
      res.setHeader('cache-control', 'no-cache');
      res.end(readFileSync(join(dir, path)));
    } catch { res.statusCode = 404; res.end(); }
  }).listen(0);
  const url = `http://localhost:${(server.address() as AddressInfo).port}/Finance-App/`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(url);
  await page.getByRole('button', { name: 'Carry on in the browser' }).click();
  await page.getByRole('button', { name: /Enter my holdings/ }).click();
  await page.getByLabel('TSLA shares you own').fill('77');
  await page.getByRole('button', { name: 'See my projection' }).click();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(500);

  // Restart with no network at all, in a new page.
  await context.setOffline(true);
  const again = await context.newPage();
  const errors: string[] = [];
  again.on('pageerror', (e) => errors.push(e.message));
  await again.goto(url);
  await expect(again.getByTestId(projected)).toBeVisible();
  await open(again, 'more/holdings');
  await expect(again.getByLabel('No account set').first()).toHaveValue('77');
  expect(await again.evaluate(() => document.fonts.check("16px 'Hanken Grotesk'"))).toBe(true);
  expect(errors).toEqual([]);
  const check = again.getByRole('button', { name: 'Check for updates' });
  const answer = again.getByRole('main').getByRole('status');
  await open(again, 'more');
  await expect(again.getByText(/^Version v\.\d+\.\d+$/)).toBeVisible();
  await check.click();
  await expect(answer).toContainText('offline');
  await context.setOffline(false);
  await check.click();
  await expect(answer).toHaveText('You have the latest version.');
  await page.close();

  // Publish a new version and take the update straight after an edit that is not yet saved.
  const html = readFileSync(join(dir, 'index.html'), 'utf8').replace('<title>Trading Projections</title>', '<title>New version</title>');
  writeFileSync(join(dir, 'index.html'), html);
  const sw = readFileSync(join(dir, 'sw.js'), 'utf8');
  const next = sw.replace(/(url:"index\.html",revision:")[^"]+/, '$1new').replace(/(revision:")[^"]+(",url:"index\.html")/, '$1new$2');
  expect(next).not.toBe(sw);
  writeFileSync(join(dir, 'sw.js'), next);
  await check.click();
  await expect(again.getByText('Update available')).toBeVisible();
  await expect(answer).toContainText('A new version is ready');
  // After "Later", checking again brings the offer back.
  await again.getByRole('button', { name: 'Later' }).click();
  await expect(again.getByText('Update available')).toHaveCount(0);
  await check.click();
  await expect(again.getByText('Update available')).toBeVisible();
  await open(again, 'more/holdings');
  await again.getByLabel('No account set').first().fill('78');
  await again.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(again).toHaveTitle('New version');
  await expect(again.getByLabel('No account set').first()).toHaveValue('78');
  await context.close();
  server.close();
});

test('a chart with one line still shows its value', async ({ page }) => {
  await startDemo(page);
  await open(page, 'compare');
  const figures = page.locator('figure li');
  await expect(figures).toHaveCount(3);
  const chosen = page.getByRole('group', { name: /^Scenarios/ }).getByRole('button', { pressed: true });
  await chosen.last().click();
  await chosen.last().click();
  await expect(figures).toHaveCount(1);
  await expect(figures).toContainText(/£[\d,]+/);
  await expect(page.locator('figure').getByText(/^End of 20\d\d$/)).toBeVisible();
  // The same on Saved plans with only the current plan ticked.
  await open(page, 'compare/plans');
  await page.getByRole('button', { name: 'Save current plan' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save plan' }).click();
  await page.getByRole('checkbox', { checked: true }).last().uncheck();
  await expect(figures).toHaveCount(1);
  await expect(figures).toContainText(/£[\d,]+/);
});
