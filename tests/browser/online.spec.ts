import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { articles, pages } from './pages.ts';

const SITE = 'https://www.nexushq.tech';

for (const path of pages) {
  test(`what search engines and chats read: ${path}`, async ({ page, request }) => {
    await page.goto(path);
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
  await page.goto('/');
  const links = page.getByRole('contentinfo').getByRole('link');
  expect(await links.evaluateAll((all) => all.map((a) => [a.textContent, a.getAttribute('href')]))).toEqual([
    ['Code on GitHub', 'https://github.com/fardanahmed/nexushq-review'],
    ['Articles', '/articles/'],
    ['Fardan Ahmed Khan', 'https://fardanahmed.github.io/'],
  ]);
  for (const path of [...pages.slice(1), '/404.html']) {
    await page.goto(path);
    await expect(page.locator('footer'), path).toHaveCount(0);
  }
});

test('robots.txt leads to the sitemap, the sitemap to every page and to nothing else', async ({ request }) => {
  const text = async (path: string) => (await request.get(path)).text();
  const places = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
  const index = /^Sitemap: (.+)$/m.exec(await text('/robots.txt'))![1]!.trim();
  expect(index).toBe(`${SITE}/sitemap-index.xml`);
  const [first] = places(await text(new URL(index).pathname));
  expect(places(await text(new URL(first!).pathname)).sort()).toEqual(pages.map((path) => SITE + path).sort());
});

test('articles: who wrote it, when and how, the same in the page, the list and the feed', async ({ page, request }) => {
  const feed = await (await request.get('/rss.xml')).text();
  for (const path of articles) {
    await page.goto('/articles/');
    await page.locator(`main a[href="${path}"]`).click();
    await expect(page).toHaveURL(path);
    const title = await page.locator('h1').innerText();
    const date = await page.locator('time').getAttribute('datetime');
    const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
    expect([data['@type'], data.headline, data.datePublished, data.mainEntityOfPage]).toEqual([
      'Article',
      title,
      date,
      SITE + path,
    ]);
    await expect(page.locator('main').getByRole('link', { name: data.author.name })).toHaveAttribute(
      'href',
      data.author.url,
    );
    await expect(page.locator('main')).toContainText('I use AI tools');
    expect(await page.title()).toBe(`${title} | NexusHQ`);
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'article');
    expect(feed).toContain(`<link>${SITE}${path}</link>`);
    expect(feed).toContain(`<pubDate>${new Date(date!).toUTCString()}</pubDate>`);
    // Links to our own pages have to lead somewhere. The others are checked by hand: their servers may be slow.
    for (const href of await page
      .locator('main a[href^="/"]')
      .evaluateAll((all) => all.map((a) => a.getAttribute('href')!)))
      expect((await request.get(href)).status(), href).toBe(200);
  }
  const broken = await page.evaluate(
    (xml) => !!new DOMParser().parseFromString(xml, 'text/xml').querySelector('parsererror'),
    feed,
  );
  expect(broken).toBe(false);
});

test('a missing page is not for search engines', async ({ page }) => {
  await page.goto('/404.html');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex');
  await expect(page.locator('link[rel=canonical]')).toHaveCount(0);
});

test('the test address stays out of Google, the real one does not', () => {
  const { headers } = JSON.parse(readFileSync('vercel.json', 'utf8'));
  // Nobody may show the desk inside their own page and catch the clicks.
  expect(
    JSON.stringify(headers.find((rule: { source: string; has?: unknown }) => rule.source === '/(.*)' && !rule.has)),
  ).toContain('{"key":"X-Frame-Options","value":"DENY"}');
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
