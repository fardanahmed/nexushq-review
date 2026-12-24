import { expect, type Page } from '@playwright/test';
import { pages } from './pages.ts';

/** Goes through all pages and states at this width. Nothing may be cut off or reach over the edge. */
export async function fits(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 });
  const check = async (where: string) => {
    const faults = await page.evaluate(() => {
      const edge = document.documentElement.clientWidth;
      const scrolls = (e: Element | null): boolean =>
        !!e && (/auto|scroll/.test(getComputedStyle(e).overflowX) || scrolls(e.parentElement));
      return [...document.querySelectorAll('body *')]
        .filter((e) => !e.closest('.lens, .skip, .said') && !scrolls(e.parentElement))
        .filter((e) => {
          const { right, left } = e.getBoundingClientRect();
          return (
            right > edge + 1 ||
            left < -1 ||
            (/BUTTON|SELECT|SUMMARY|LABEL/.test(e.tagName) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth)
          );
        })
        .map((e) => `${e.tagName}.${e.className} ${e.textContent?.slice(0, 30)}`);
    });
    expect(faults, where).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), where).toBeLessThanOrEqual(width);
  };
  await page.goto('/');
  await page.waitForFunction(() => window.ready);
  await check('first screen');
  await page.getByRole('button', { name: '3 April 2026' }).click();
  await page.locator('.settings summary').click();
  await page.getByText('Set up this field').click();
  await check('desk');
  await page.getByRole('button', { name: /^Delivered on/ }).click();
  await check('date');
  for (const path of [...pages.slice(1), '/404.html']) {
    await page.goto(path);
    await check(path);
  }
}
