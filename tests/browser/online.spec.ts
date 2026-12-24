import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const SITE = 'https://www.nexushq.tech';
const pages = ['/', '/viewer/', '/threshold/'];

for (const path of pages) {
  test(`what search engines and chats read: ${path}`, async ({ page, request }) => {
    await page.goto(path);
    const meta = (name: string) =>
      page.locator(`meta[property="${name}"], meta[name="${name}"]`).getAttribute('content');
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', SITE + path);
    expect(await meta('og:url')).toBe(SITE + path);
    expect(await meta('og:title')).toBe(await page.title());
    expect(await meta('og:description')).toBe(await meta('description'));
    expect(await meta('theme-color')).toBe('#ffffff');
    expect(await page.locator('h1').count()).toBe(1);

    const picture = (await meta('og:image'))!;
    expect(picture.startsWith(`${SITE}/`)).toBe(true);
    const png = await (await request.get(new URL(picture).pathname)).body();
    // The size of a PNG stands in its first bytes.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    for (const icon of await page.locator('link[rel~=icon], link[rel=apple-touch-icon]').all())
      expect((await request.get((await icon.getAttribute('href'))!)).status()).toBe(200);

    const footer = page.getByRole('contentinfo');
    await expect(footer.getByRole('link', { name: 'Code on GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/fardanahmed/nexushq-review',
    );
    await expect(footer.getByRole('link', { name: 'Fardan Ahmed Khan' })).toHaveAttribute(
      'href',
      'https://fardanahmed.github.io/',
    );
  });
}

test('robots.txt leads to the sitemap, the sitemap to every page and to nothing else', async ({ request }) => {
  const text = async (path: string) => (await request.get(path)).text();
  const places = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
  const index = /^Sitemap: (.+)$/m.exec(await text('/robots.txt'))![1]!.trim();
  expect(index).toBe(`${SITE}/sitemap-index.xml`);
  const [first] = places(await text(new URL(index).pathname));
  expect(places(await text(new URL(first!).pathname)).sort()).toEqual(pages.map((path) => SITE + path).sort());
});

test('a missing page is not for search engines', async ({ page }) => {
  await page.goto('/404.html');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex');
  await expect(page.locator('link[rel=canonical]')).toHaveCount(0);
});

test('the test address stays out of Google, the real one does not', () => {
  const { headers } = JSON.parse(readFileSync('vercel.json', 'utf8'));
  const robots = headers.filter((rule: { headers: { key: string }[] }) =>
    rule.headers.some((h) => h.key === 'X-Robots-Tag'),
  );
  expect(robots).toEqual([
    {
      source: '/(.*)',
      has: [{ type: 'host', value: { suf: '.vercel.app' } }],
      headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
    },
  ]);
});
