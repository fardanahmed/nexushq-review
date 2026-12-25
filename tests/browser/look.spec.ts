import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

type Box = { x: number; y: number; width: number; height: number };
const { fields } = JSON.parse(readFileSync('src/demo/forms.json', 'utf8')).forms[0] as {
  fields: { name: string; box: { x: number; y: number; w: number; h: number } }[];
};
const LABEL = 0.026; // The printed name of a field stands this far above its line.

test('the mark is on the date, and the glass lies on the paper but on no writing, from 320 to 1920 px', async ({
  page,
}) => {
  for (const [width, height] of [
    [320, 640],
    [360, 740],
    [390, 844],
    [600, 900],
    [768, 1024],
    [959, 800],
    [960, 700],
    [1024, 768],
    [1200, 630],
    [1366, 650],
    [1440, 900],
    [1680, 1050],
    [1920, 1080],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('./');
    const at = `${width} x ${height}`;
    const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
    const [glass, picture, paper, mark] = [
      await box('.band'),
      await box('.sheet img'),
      await box('.document'),
      await box('.mark'),
    ];
    const over = (a: Box, b: Box) => [
      Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
      Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
    ];
    const place = ({ x, y, w, h }: (typeof fields)[number]['box'], above = 0) => ({
      x: picture.x + x * picture.width,
      y: picture.y + (y - above) * picture.height,
      width: w * picture.width,
      height: (h + above) * picture.height,
    });
    const date = place(fields.find(({ name }) => name === 'Delivered on')!.box);
    for (const side of ['x', 'y', 'width', 'height'] as const)
      expect(Math.abs(mark[side] - date[side]), `the mark is on the date at ${at}`).toBeLessThan(2);

    const writing = [{ name: 'the title', box: { x: 0.07, y: 0.05, w: 0.5, h: 0.06 } }, ...fields];
    for (const { name, box: b } of writing) {
      const line = place(b, LABEL);
      // On a phone the lower part of the form is not shown at all. Then there is nothing to cover.
      const shown = await page.evaluate(({ x, y, width, height }) => {
        const card = document.querySelector<HTMLElement>('.band')!;
        card.style.visibility = 'hidden';
        scrollTo({ top: y - innerHeight / 2, behavior: 'instant' });
        const hit = [0.1, 0.5, 0.9].some((part) =>
          document.elementFromPoint(x + width / 2, y + height * part - scrollY)?.closest('.sheet'),
        );
        card.style.visibility = '';
        scrollTo({ top: 0, behavior: 'instant' });
        return hit;
      }, line);
      if (shown) expect(Math.min(...over(glass, line)), `${name} is under the glass at ${at}`).toBeLessThanOrEqual(0);
      else expect(line.y, `${name} is not shown at ${at}`).toBeGreaterThan(date.y);
    }
    const [across, down] = over(glass, paper);
    expect(Math.min(across!, down!), `glass on paper at ${at}`).toBeGreaterThanOrEqual(width < 960 ? 40 : 60);
  }
});

/** The lowest contrast of any text with the dots that are really behind it: spots, glass and pictures included. */
async function lowest(page: Page, counter: Page) {
  const texts = await page.evaluate(() => {
    const found: { text: string; color: string; large: boolean; box: number[] }[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walk.nextNode()) {
      const node = walk.currentNode as Text;
      const parent = node.parentElement!;
      if (!node.data.trim() || parent.closest('.said, .skip, noscript, script, option, textarea')) continue;
      if (!parent.checkVisibility()) continue;
      const { color, fontSize, fontWeight } = getComputedStyle(parent);
      const size = parseFloat(fontSize);
      range.selectNodeContents(node);
      for (const { x, y, width, height } of range.getClientRects()) {
        // Only what can be seen now: inside the window, and not under something else.
        const top = document.elementFromPoint(x + width / 2, y + height / 2);
        if (width > 1 && y >= 0 && y + height <= innerHeight && top && (parent.contains(top) || top.contains(parent)))
          found.push({
            text: node.data.trim().slice(0, 40),
            color,
            large: size >= 24 || (size >= 18.66 && Number(fontWeight) >= 700),
            box: [x, y, width, height],
          });
      }
    }
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('* { color: transparent !important; text-decoration-color: transparent !important }');
    document.adoptedStyleSheets = [sheet];
    return found;
  });
  const picture = (await page.screenshot({ animations: 'disabled' })).toString('base64');
  await page.evaluate(() => (document.adoptedStyleSheets = []));
  return counter.evaluate(
    async ({ picture, texts }) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob());
      const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
      const pen = canvas.getContext('2d', { willReadFrequently: true })!;
      pen.drawImage(bitmap, 0, 0);
      const light = (rgb: ArrayLike<number>) =>
        [0.2126, 0.7152, 0.0722].reduce((sum, part, i) => {
          const c = rgb[i]! / 255;
          return sum + part * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
        }, 0);
      const low: string[] = [];
      let least = 21;
      for (const { text, color, large, box } of texts) {
        const [x, y, w, h] = box.map(Math.round) as [number, number, number, number];
        if (x < 0 || y < 0 || x + w > bitmap.width || y + h > bitmap.height) continue;
        const ink = light(color.match(/[\d.]+/g)!.map(Number));
        const dots = pen.getImageData(x, y, w, h).data;
        let worst = 21;
        for (let i = 0; i < dots.length; i += 4) {
          const ground = light(dots.subarray(i, i + 3));
          worst = Math.min(worst, (Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05));
        }
        least = Math.min(least, worst);
        if (worst < (large ? 3 : 4.5)) low.push(`${text}: ${worst.toFixed(2)}`);
      }
      return { low, least: Number(least.toFixed(2)), texts: texts.length };
    },
    { picture, texts },
  );
}

test('under the mouse the handwriting grows where it stands', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => document.fonts.ready.then(() => {})); // The typeface moves the lines when it comes.
  const lens = (await page.locator('.band .lens').boundingBox())!;
  /** How wide the page is drawn, and which place of it lies in the middle of the cut-out. */
  const seen = async () => {
    const { x, y, width, height } = (await page.locator('.band .lens img').boundingBox())!;
    return { width, x: (lens.x + lens.width / 2 - x) / width, y: (lens.y + lens.height / 2 - y) / height };
  };
  const before = await seen();
  await page.locator('.band p').first().hover();
  await expect.poll(async () => (await seen()).width / before.width).toBeCloseTo(1.04, 3);
  const after = await seen();
  expect(after.x).toBeCloseTo(before.x, 3);
  expect(after.y).toBeCloseTo(before.y, 3);
});

test('all text can be read on what is really behind it', async ({ page, context }) => {
  const counter = await context.newPage();
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    const check = async (name: string) => {
      const low: string[] = [];
      let [least, texts, more] = [21, 0, true];
      while (more) {
        const part = await lowest(page, counter);
        low.push(...part.low);
        least = Math.min(least, part.least);
        texts += part.texts;
        more = await page.evaluate(() => {
          const before = scrollY;
          scrollBy({ top: innerHeight * 0.6, behavior: 'instant' });
          return scrollY > before;
        });
      }
      test.info().annotations.push({ type: 'contrast', description: `${name} ${width}: ${least} (${texts} texts)` });
      expect(texts, name).toBeGreaterThan(10);
      expect(low, `${name} at ${width}`).toEqual([]);
    };
    for (const path of ['/', '/viewer/', '/threshold/']) {
      await page.goto(`.${path}`);
      await page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
      await check(path);
    }
    await page.goto('./');
    await page.waitForFunction(() => window.ready);
    await page.getByRole('button', { name: '3 April 2026' }).click();
    await page.locator('.settings summary').click();
    await page.getByText('Set up this field').click();
    await check('desk');
  }
});
