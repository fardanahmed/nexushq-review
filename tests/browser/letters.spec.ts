import { expect, test } from '@playwright/test';
import { fits } from './fits.ts';

// A browser whose own letters are set to twice the size, as people do who need it.
test.use({ launchOptions: { args: ['--blink-settings=defaultFontSize=32'] } });

for (const width of [320, 390, 1440]) {
  test(`letters at 200 %, ${width} px: nothing is cut off, nothing scrolls sideways`, async ({ page }) => {
    await fits(page, width);
    expect(await page.evaluate(() => getComputedStyle(document.body).fontSize)).toBe('32px');
  });
}
