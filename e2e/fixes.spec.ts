import { expect, test, type Page } from '@playwright/test';
import { open, PAGES, SETUP, startDemo, sticksOut, watchErrors } from './helpers.ts';

test.use({ viewport: { width: 390, height: 844 } });
const saved = (page: Page) => page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('trading-projections:data')!); });
const box = (page: Page, name: string | RegExp) => page.getByRole('textbox', { name, exact: true });
const wait = (page: Page) => page.waitForTimeout(300);
async function importSetup(page: Page) {
  await open(page, 'more/backup');
  await page.getByLabel('Or paste the text of the file').fill(JSON.stringify(SETUP));
  await page.getByRole('button', { name: 'Check pasted text' }).click();
  await page.getByRole('button', { name: 'Import setup' }).click();
}
/** Back to the top, once any scrolling still in motion has stopped. */
const toTop = (page: Page) => expect.poll(async () => { await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(120); return page.evaluate(() => window.scrollY); }).toBe(0);
/** Real touch events, so that the browser itself decides what scrolls. */
async function swipe(page: Page, from: [number, number], to: [number, number]) {
  const c = await page.context().newCDPSession(page);
  const at = (x: number, y: number) => ({ touchPoints: [{ x, y }] });
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', ...at(...from) });
  for (let i = 1; i <= 8; i++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', ...at(from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8) });
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(150);
}

test('the result stays in view while you move the sliders', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await startDemo(page);
  const pinned = page.getByTestId('pinned');
  await expect(pinned).toHaveCount(0);
  await page.getByRole('slider', { name: 'Monthly amount slider' }).scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 600);
  await expect(pinned).toBeInViewport();
  const text = await page.getByTestId('projected').innerText();
  await expect(pinned).toContainText(text);
  await page.getByRole('slider', { name: 'Monthly amount slider' }).press('ArrowRight');
  await expect(pinned).not.toContainText(text);
  await expect(pinned).toContainText(await page.getByTestId('projected').innerText());
  await pinned.click();
  await expect(pinned).toHaveCount(0);
});

test('a share price opens how the scenario reaches it', async ({ page }) => {
  await startDemo(page);
  await open(page, 'scenarios/claude-base');
  await page.getByRole('button', { name: 'Use for both stocks' }).click();
  await open(page, 'projections');
  const year = (y: number) => page.locator('details', { has: page.locator('summary', { hasText: String(y) }) });
  const openYear = async (y: number) => { if (!(await year(y).getAttribute('open').then((x) => x !== null))) await year(y).locator('summary').click(); };
  await openYear(2034);
  const button = year(2034).getByRole('button', { name: /How TSLA gets there/ });
  const shown = (await button.innerText()).trim();
  await button.click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText(shown);
  await expect(sheet).toContainText('does not set a price for 2034');
  await expect(sheet).toContainText('How 2036 reaches');
  await sheet.getByRole('link', { name: /Open Claude: Base/ }).click();
  await expect(page.getByRole('radio', { name: '2036' })).toBeChecked();
  await open(page, 'projections');
  await page.getByText('If merged', { exact: true }).click();
  await openYear(2033);
  await year(2033).getByRole('button', { name: /How the merged price/ }).click();
  await expect(sheet).toContainText('Together');
  await sheet.getByRole('button', { name: "Tesla's price" }).click();
  await expect(sheet).toContainText('How 2033 reaches');
  await sheet.getByRole('button', { name: 'Back to merged price' }).click();
  await expect(sheet).toContainText('Merged shares by then');
});

test('undo does not uncover hidden balances', async ({ page }) => {
  await startDemo(page);
  await page.getByRole('slider', { name: 'Monthly amount slider' }).press('ArrowRight');
  await page.getByRole('button', { name: 'Hide balances' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByTestId('projected')).toHaveText('£•••••');
});

test('number boxes read commas safely and never keep a half-typed value', async ({ page }) => {
  await startDemo(page);
  const amount = box(page, 'Monthly amount');
  const error = page.getByRole('alert');
  const stored = async () => (await saved(page)).plan.monthlyGbp;
  await amount.fill('12,5');
  expect(await stored()).toBe(200);
  await amount.blur();
  await expect(error).toContainText('full stop');
  expect(await stored()).toBe(200);
  await amount.fill('1.234,50');
  await expect(error).toBeVisible();
  expect(await stored()).toBe(200);
  await amount.fill('1,250');
  await expect(error).toHaveCount(0);
  expect(await stored()).toBe(1250);
  await amount.blur();
  // Deleting it all and leaving puts the old value back.
  await amount.focus();
  for (let i = 0; i < 4; i++) await amount.press('Backspace');
  await amount.blur();
  await expect(amount).toHaveValue('1250');
  expect(await stored()).toBe(1250);
  // Too big: the digits typed on the way must not stick.
  await amount.focus();
  await amount.fill('');
  await amount.pressSequentially('5000000');
  expect(await stored()).toBe(1250);
  await amount.blur();
  await expect(error).toContainText('Using £1,250 for now');
  // A change from elsewhere clears the old text and message.
  await page.getByRole('slider', { name: 'Monthly amount slider' }).press('ArrowRight');
  await expect(error).toHaveCount(0);
  await expect(amount).toHaveValue(String(await stored()));
});

test('typing a whole number undoes in one step', async ({ page }) => {
  await startDemo(page);
  const amount = box(page, 'Monthly amount');
  await amount.fill('');
  await amount.pressSequentially('375', { delay: 30 });
  await amount.blur();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(amount).toHaveValue('200');
});

test('forms do not submit while a box shows a problem', async ({ page }) => {
  await startDemo(page);
  await open(page, 'more/purchases');
  await page.getByRole('button', { name: 'Log purchase' }).first().click();
  const sheet = page.getByRole('dialog');
  const submit = sheet.getByRole('button', { name: 'Log purchase' });
  await sheet.getByLabel('Shares', { exact: true }).fill('2');
  await sheet.getByLabel('Price per share').fill('12,5');
  await submit.click();
  await expect(sheet).toBeVisible();
  await sheet.getByLabel('Price per share').fill('321');
  // A typed price stays when the stock changes.
  await sheet.getByText('SPCX', { exact: true }).click();
  await expect(sheet.getByLabel('Price per share')).toHaveValue('321');
  await submit.click();
  await expect(sheet).toHaveCount(0);
  expect((await saved(page)).purchases).toMatchObject([{ stock: 'SPCX', shares: 2, priceUsd: 321 }]);
  await open(page, 'more/contributions');
  await page.getByRole('button', { name: 'Add lump sum' }).click();
  await sheet.getByLabel('Amount').fill('1.000,00');
  await sheet.getByRole('button', { name: 'Add lump sum' }).click();
  await expect(sheet).toBeVisible();
});

test('undo on a message only undoes the change it is about', async ({ page }) => {
  await startDemo(page);
  await open(page, 'scenarios/claude-bear');
  await page.getByRole('button', { name: 'Use for both stocks' }).click();
  const message = page.getByRole('status').filter({ hasText: 'for both stocks' });
  await expect(message).toBeVisible();
  await box(page, 'Forward P/E').first().fill('20');
  await expect(message).toHaveCount(0);
});

test('scrolling over a chart leaves the year alone, but tapping and dragging still work', async ({ page }) => {
  await startDemo(page);
  const chart = page.locator('figure svg.touch-pan-y');
  const b = (await chart.boundingBox())!;
  const year = page.getByRole('slider', { name: 'Year', exact: true });
  const now = () => year.getAttribute('aria-valuetext');
  const before = await now();
  const [x, y] = [b.x + b.width * 0.35, b.y + b.height * 0.6];
  await swipe(page, [x, y], [x + 4, y - 180]);
  expect(await now()).toBe(before);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
  // The same for the year slider under the chart.
  await toTop(page);
  const r = (await year.boundingBox())!;
  await swipe(page, [r.x + r.width * 0.35, r.y + r.height / 2], [r.x + r.width * 0.35 + 4, r.y - 180]);
  expect(await now()).toBe(before);
  await toTop(page);
  const c = (await chart.boundingBox())!;
  expect(c.y).toBeCloseTo(b.y, 0);
  await swipe(page, [x, y], [x + 60, y + 3]);
  const dragged = await now();
  expect(dragged).not.toBe(before);
  await page.touchscreen.tap(x, y);
  await expect.poll(now).not.toBe(dragged);
});

test('nothing leaks while balances are hidden', async ({ page }) => {
  await startDemo(page);
  await importSetup(page);
  await page.getByRole('button', { name: 'Hide balances' }).click();
  await open(page, 'home');
  await expect(page.getByRole('slider', { name: 'Monthly amount slider' })).toHaveCount(0);
  await box(page, 'Monthly amount').fill('x');
  await box(page, 'Monthly amount').blur();
  await expect(page.getByRole('alert')).toContainText('Using your last value');
  await open(page, 'more/backup');
  await page.getByLabel('Or paste the text of the file').fill(JSON.stringify({ ...SETUP, holdings: { ...SETUP.holdings, TSLA: { isa: 77, invest: 0, unassigned: 0 } }, plan: { ...SETUP.plan, monthlyGbp: 444 } }));
  await page.getByRole('button', { name: 'Check pasted text' }).click();
  await expect(page.getByText('What will change')).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText(/77|444|£300/);
});

test('a merger after the last year is not counted, and the screen says so', async ({ page }) => {
  await startDemo(page);
  await open(page, 'compare/merger');
  const when = page.getByLabel('Merger completes');
  await when.selectOption({ label: 'End of 2036' });
  await open(page, 'more/settings');
  await page.getByLabel('Project up to').selectOption('2030');
  await open(page, 'compare/merger');
  await expect(when.locator('option:checked')).toHaveText('End of 2036, after your last year');
  await expect(page.getByText(/so it has no effect here/)).toBeVisible();
});

test('a merger split that rounds to nothing can still be saved', async ({ page }) => {
  await startDemo(page);
  await open(page, 'more/merger');
  await box(page, 'SpaceX').fill('0.001');
  await open(page, 'compare/merger');
  await page.getByText('Market ratio', { exact: true }).click();
  await page.getByText('Custom', { exact: true }).click();
  expect((await saved(page)).plan.customShare).toBe(0.01);
  await page.reload();
  await expect(page.getByText('Merger explorer')).toBeVisible();
});

test('scenarios say when they are changed, copied, deleted or gone', async ({ page }) => {
  await startDemo(page);
  await importSetup(page);
  await open(page, 'scenarios/example');
  await expect(page.getByText(/^Imported/)).not.toContainText('with your changes');
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Example values copy');
  await page.getByRole('button', { name: 'Undo' }).last().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Scenarios');
  for (const name of ['Example values copy', 'Example values copy 2']) {
    await open(page, 'scenarios/example');
    await page.getByRole('button', { name: 'Duplicate' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  }
  const name = page.getByLabel('Name', { exact: true });
  await name.fill('');
  await expect(name).toHaveValue('');
  await name.fill('Mine');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mine');
  await page.getByRole('button', { name: 'Use for both stocks' }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText(/Mine deleted\. .+ replaces it in your plan\./)).toBeVisible();
});

test('opening a later year keeps it where it was tapped', async ({ page }) => {
  await startDemo(page);
  await open(page, 'projections');
  await page.locator('summary').filter({ hasText: '2027' }).click();
  await wait(page);
  const s = page.locator('summary').filter({ hasText: '2030' });
  await s.scrollIntoViewIfNeeded();
  const top = async () => (await s.boundingBox())!.y;
  await page.evaluate(() => window.scrollBy(0, 200));
  await wait(page);
  const before = await top();
  await s.click();
  await wait(page);
  expect(Math.abs((await top()) - before)).toBeLessThan(3);
});

test('addresses that do not exist never blank the app', async ({ page }) => {
  const errors = watchErrors(page);
  await startDemo(page);
  for (const path of ['scenarios/%zz', 'constructor', 'more/nope', '__proto__', 'compare/x/y']) {
    await open(page, path);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 }).or(page.getByTestId('projected')).first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('with nothing held and nothing paid in, no figure reads NaN', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Carry on in the browser' }).click();
  await page.getByRole('button', { name: /Enter my holdings/ }).click();
  await page.getByLabel('Amount you invest each month').fill('0');
  await page.getByRole('button', { name: 'See my projection' }).click();
  for (const path of PAGES) {
    await open(page, path);
    await expect(page.locator('body')).not.toContainText(/NaN|Infinity|undefined/);
  }
});

test('more than six plans can be compared six at a time', async ({ page }) => {
  await startDemo(page);
  await open(page, 'compare/plans');
  for (let i = 0; i < 7; i++) {
    await page.getByRole('button', { name: 'Save current plan' }).click();
    await page.getByRole('dialog').getByRole('button', { name: /Save/ }).click();
  }
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(6);
  await expect(page.getByRole('checkbox', { checked: false }).first()).toBeDisabled();
  await page.getByRole('checkbox', { checked: true }).first().uncheck();
  await expect(page.getByRole('checkbox', { checked: false }).last()).toBeEnabled();
});

for (const [width, size, half] of [[390, '200%', 0], [390, '200%', 1], [320, '150%', 0], [320, '150%', 1]] as const) {
  test(`fits ${width}px with text at ${size} (${half + 1} of 2)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await startDemo(page);
    await open(page, 'compare/plans');
    await page.getByRole('button', { name: 'Save current plan' }).click();
    await page.getByRole('dialog').getByRole('button', { name: /Save/ }).click();
    await page.addStyleTag({ content: `html{font-size:${size}!important}` });
    const wide: Record<string, string[]> = {};
    for (const path of PAGES.filter((_, i) => i % 2 === half)) {
      await open(page, path);
      await page.waitForTimeout(120);
      const out = await sticksOut(page);
      if (out.length) wide[path] = out.slice(0, 5);
    }
    expect(wide).toEqual({});
  });
}
