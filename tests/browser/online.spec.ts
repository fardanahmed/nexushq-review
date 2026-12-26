import { expect, test } from '@playwright/test';

const SITE = 'https://fardanahmed.github.io/review-desk';
const pages = ['/', '/viewer/', '/threshold/'];

for (const path of pages) {
  test(`what search engines and chats read: ${path}`, async ({ page, request }) => {
    await page.goto(`.${path}`);
    const meta = (name: string) =>
      page.locator(`meta[property="${name}"], meta[name="${name}"]`).getAttribute('content');
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', SITE + path);
    expect(await meta('og:url')).toBe(SITE + path);
    expect(await meta('og:title')).toBe(await page.title());
    expect(await meta('og:description')).toBe(await meta('description'));
    expect(await meta('theme-color')).toBe('#f0f7ef');
    expect(await page.locator('h1').count()).toBe(1);

    const picture = (await meta('og:image'))!;
    expect(picture.startsWith(`${SITE}/`)).toBe(true);
    const png = await (await request.get(new URL(picture).pathname)).body();
    // The size of a PNG stands in its first bytes.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    for (const icon of await page.locator('link[rel~=icon], link[rel=apple-touch-icon]').all())
      expect((await request.get((await icon.getAttribute('href'))!)).status()).toBe(200);
  });
}

test('who made it, and the code: on the first page only', async ({ page }) => {
  await page.goto('./');
  const links = page.getByRole('contentinfo').getByRole('link');
  expect(await links.evaluateAll((all) => all.map((a) => [a.textContent, a.getAttribute('href')]))).toEqual([
    ['Code on GitHub', 'https://github.com/fardanahmed/review-desk'],
    ['Fardan Ahmed Khan', 'https://fardanahmed.github.io/'],
    ['Privacy', 'https://fardanahmed.github.io/privacy/'],
    ['Write to me', 'https://fardanahmed.github.io/#contact'],
  ]);
  for (const path of ['/viewer/', '/threshold/', '/404.html']) {
    await page.goto(`.${path}`);
    await expect(page.locator('footer'), path).toHaveCount(0);
  }
});

test('the sitemap leads to every page and to nothing else', async ({ request }) => {
  const text = async (path: string) => (await request.get(path)).text();
  const places = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
  const [first] = places(await text('./sitemap-index.xml'));
  expect(places(await text(new URL(first!).pathname)).sort()).toEqual(pages.map((path) => SITE + path).sort());
});

test('a missing page is not for search engines', async ({ page }) => {
  await page.goto('./404.html');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex');
  await expect(page.locator('link[rel=canonical]')).toHaveCount(0);
});
