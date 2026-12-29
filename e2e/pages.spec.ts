import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { open, PAGES, sticksOut, startDemo, watchErrors } from './helpers.ts';

for (let part = 0; part < 4; part++) {
  test(`every page is accessible, fits and is quiet (${part + 1} of 4)`, async ({ page }) => {
    const errors = watchErrors(page);
    await startDemo(page);
    for (const path of PAGES.filter((_, i) => i % 4 === part)) {
      await open(page, path);
      await expect(page.locator('h1')).toHaveCount(1);
      // Turn on whatever the page hides behind a switch, so its fields are checked too.
      if (path === 'more/tax') await page.getByRole('switch').click();
      if (path === 'projections') await page.getByRole('radio', { name: 'Table' }).check();
      await page.evaluate(() => document.querySelectorAll('main details').forEach((d) => { (d as HTMLDetailsElement).open = true; }));
      expect(await sticksOut(page), `${path} is wider than the screen`).toEqual([]);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect(violations.map((v) => `${path}: ${v.id} ${v.nodes[0]?.html}`)).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}
