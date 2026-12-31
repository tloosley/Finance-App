import { expect, test, type Page } from '@playwright/test';
import { open, PAGES, startDemo, sticksOut } from './helpers.ts';

const turnOn = async (page: Page) => { await open(page, 'more/settings'); await page.getByRole('switch', { name: /Red screen mode/ }).click(); };

/** What is hard to see through a filter that keeps only the red part of every colour. */
const hardToSee = (page: Page) => page.evaluate(() => {
  type C = [number, number, number, number];
  const read = (s: string): C => { const n = (s.match(/[\d.]+/g) ?? []).map(Number); return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, n[3] ?? 1]; };
  const light = (c: C) => { const x = c[0] / 255; return 0.2126 * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); };
  const ratio = (a: C, b: C) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };
  const behind = (e: Element | null): C => { for (; e; e = e.parentElement) { const c = read(getComputedStyle(e).backgroundColor); if (c[3] === 1) return c; } return [255, 255, 255, 1]; };
  const out = new Set<string>();
  for (const e of document.querySelectorAll('body *')) {
    const box = e.getBoundingClientRect();
    if (!box.width || !box.height || e.closest('.sr-only, svg, option, [disabled], .opacity-0')) continue;
    const css = getComputedStyle(e);
    const what = `${e.tagName} "${(e.textContent ?? '').trim().slice(0, 30)}"`;
    const texts = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
    const own = read(css.color);
    if (texts && ratio(own, behind(e)) < 4.5) out.add(`text ${what} ${css.color}`);
    if (own[0] !== own[1] || own[1] !== own[2]) out.add(`coloured ${what} ${css.color}`);
    // A button or box needs a fill or an outline that stands out from what is around it.
    if (e.matches('button.rounded-lg.px-4:not(.text-accent), select, input[type=date], input[type=month], textarea')) {
      const around = behind(e.parentElement);
      const edge = parseFloat(css.borderTopWidth) > 0 ? ratio(read(css.borderTopColor), around) : 1;
      if (Math.max(edge, ratio(behind(e), around)) < 3) out.add(`edge ${what}`);
    }
  }
  return [...out];
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });
    test(`everything can be seen through a red filter, ${colorScheme}`, async ({ page }) => {
      await startDemo(page);
      // The normal colours fail, which shows that the check works.
      expect((await hardToSee(page)).length).toBeGreaterThan(0);
      await turnOn(page);
      const bad: Record<string, string[]> = {};
      for (const path of PAGES) {
        await open(page, path);
        await expect(page.locator('h1').first()).toBeAttached();
        const found = [...(await hardToSee(page)), ...(await sticksOut(page))];
        if (found.length) bad[path] = found.slice(0, 6);
      }
      expect(bad).toEqual({});
    });
  });
}

test('red screen mode survives undo and a restart, and gives each line its own pattern', async ({ page }) => {
  await startDemo(page);
  await page.getByRole('slider', { name: 'Monthly amount slider' }).press('ArrowRight');
  await turnOn(page);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-red', '');
  await open(page, 'compare');
  const patterns = await page.locator('figure li svg line').evaluateAll((l) => l.map((x) => x.getAttribute('stroke-dasharray')));
  expect(patterns.length).toBe(3);
  expect(new Set(patterns).size).toBe(3);
});

test('a plan can be duplicated, and the copy is separate', async ({ page }) => {
  await startDemo(page);
  await open(page, 'compare/plans');
  await page.getByRole('button', { name: 'Save current plan' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Name').fill('First');
  await sheet.getByRole('button', { name: 'Save plan' }).click();
  await page.getByRole('button', { name: 'Duplicate Current plan' }).click();
  await sheet.getByLabel('Name').fill('Last');
  await sheet.getByRole('button', { name: 'Create copy' }).click();
  await page.getByRole('button', { name: 'Duplicate First' }).click();
  await expect(sheet.getByLabel('Name')).toHaveValue('First copy');
  await sheet.getByRole('button', { name: 'Create copy' }).click();
  // The copy sits under its original and joins the comparison.
  await expect(page.getByRole('main').locator('label[for^=plan-]')).toHaveText(['Current plan', 'First', 'First copy', 'Last']);
  await expect(page.getByRole('checkbox', { name: 'First copy' })).toBeChecked();
  const row = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('checkbox', { name, exact: true }) });
  // All four buttons fit on one line of a small phone.
  const tops = await row('First copy').getByRole('button').evaluateAll((b) => b.map((x) => Math.round(x.getBoundingClientRect().top)));
  expect([tops.length, new Set(tops).size]).toEqual([4, 1]);
  await open(page, 'more/contributions');
  await page.getByRole('textbox', { name: 'Monthly amount' }).fill('450');
  await open(page, 'compare/plans');
  await row('First copy').getByRole('button', { name: 'Update' }).click();
  await expect(row('First copy')).toContainText('£450 a month');
  await expect(row('First').first()).toContainText('£200 a month');
});
