import { chromium, expect, test, type Page } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';

const sample = (name: string) => `tests/samples/${name}`;
const choose = (page: Page, ...files: Parameters<ReturnType<Page['locator']>['setInputFiles']>) =>
  page.locator('input[type=file]').setInputFiles(...files);
const text = (name: string, content: unknown, mimeType = 'application/json') => ({
  name,
  mimeType,
  buffer: Buffer.from(typeof content === 'string' ? content : JSON.stringify(content)),
});
const problems = (page: Page) => page.locator('.problem');
const desk = (page: Page) => page.getByRole('region', { name: 'Review desk' });

test.beforeEach(async ({ page }) => {
  await page.goto('./viewer/');
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
});

test('a wrong file gets a plain sentence, and the page goes on working', async ({ page }) => {
  for (const [file, says] of [
    [text('a.json', '{"fields": ['), 'a.json: This is not JSON.'],
    [text('b.json', ''), 'b.json: This file is empty.'],
    [text('c.json', { hello: [] }), 'c.json: '],
    [text('d.json', 'null'), 'd.json: There are no fields in this file.'],
    [text('e.pdf', '%PDF-1.7 broken', 'application/pdf'), 'e.pdf: It could not be opened.'],
    [text('f.png', 'no picture', 'image/png'), 'f.png: This browser cannot show this kind of picture.'],
    [text('g.tiff', 'II*\0', ''), 'g.tiff: This browser cannot show this kind of picture.'],
    [text('h.docx', 'PK\u0003\u0004', ''), 'h.docx: This is not JSON.'],
  ] as const) {
    await choose(page, file);
    await expect(problems(page)).toHaveCount(1);
    await expect(problems(page)).toContainText(says);
    await expect(desk(page)).toHaveCount(0);
  }
  await choose(page, text('good.json', { Total: '12.00' }));
  await expect(problems(page)).toHaveCount(0);
  await expect(desk(page)).toBeVisible();
});

test('nothing leaves the browser, and the browser would not let it', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await choose(page, [sample('tesseract.json'), 'public/forms/delivery-note.webp']);
  await expect(page.locator('.sheet img')).toBeVisible();
  await page.getByRole('button', { name: "Can't read it" }).click();
  expect(asked.filter((url) => !url.startsWith('blob:http://localhost:4180/'))).toEqual([]);
  // Another server may refuse for its own reasons, so count what our own rule refuses.
  const refused = await page.evaluate(async () => {
    const seen: string[] = [];
    document.addEventListener('securitypolicyviolation', (event) => seen.push(event.effectiveDirective));
    await fetch('https://example.com/', { method: 'POST', body: 'x' }).catch(() => {});
    await new Promise((done) =>
      Object.assign(new Image(), { onload: done, onerror: done, src: 'https://example.com/' }),
    );
    return seen;
  });
  expect(refused).toEqual(['connect-src', 'img-src']);
});

test('Tesseract gives places in pixels: they are shown when the picture comes, and the answers stay', async ({
  page,
}) => {
  await choose(page, sample('tesseract.json'));
  await expect(desk(page)).toBeVisible();
  await expect(page.getByText('There is no picture of this page.')).toBeVisible();
  await page.getByRole('button', { name: "Can't read it" }).click();
  await expect(page.locator('.record li')).toHaveCount(1);
  const first = await page.locator('.record li').innerText();
  // Our own small copy of the page is not the picture that was read.
  await choose(page, 'public/forms/delivery-note.webp');
  await expect(problems(page)).toContainText('add the very picture that it read');
  await expect(page.locator('.mark')).toHaveCount(0);

  const png = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1800, height: 2320 });
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  await choose(page, { name: 'page.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(problems(page)).toHaveCount(0);
  expect(await page.locator('.mark').count()).toBeGreaterThan(10);
  // The word stands on the line of its field.
  await page.getByRole('button', { name: /Couriers/ }).click();
  const [sheet, mark] = [
    (await page.locator('.sheet').boundingBox())!,
    (await page.locator('.mark.chosen').boundingBox())!,
  ];
  const line = JSON.parse(readFileSync('src/demo/forms.json', 'utf8')).forms[0].fields[9].box;
  const middle = (mark.y + mark.height / 2 - sheet.y) / sheet.height;
  expect(middle).toBeGreaterThan(line.y);
  expect(middle).toBeLessThan(line.y + line.h);
  await expect(page.locator('.record li')).toHaveText(first);
});

test('a PDF is drawn in the browser, and each page shows its own fields', async ({ page }) => {
  // Only Chromium can make a PDF.
  const browser = await chromium.launch();
  const maker = await browser.newPage();
  await maker.setContent(
    '<h1 style="font:60px Arial">Page one</h1><h1 style="font:60px Arial;break-before:page">Page two</h1>',
  );
  const pdf = await maker.pdf({ format: 'A4' });
  await browser.close();
  const box = { x: 0.05, y: 0.05, w: 0.4, h: 0.08 };
  const result = {
    pages: [{}, {}],
    fields: [1, 2].map((n) => ({
      name: `Title ${n}`,
      value: 'x',
      confidence: 0.4,
      page: n,
      box: { ...box, y: n === 2 ? 0.9 : 0.05 },
    })),
  };
  await choose(page, [{ name: 'two.pdf', mimeType: 'application/pdf', buffer: pdf }, text('two.json', result)]);
  await expect(page.getByRole('region', { name: 'Page 1 of 2' })).toBeVisible();
  const shown = () =>
    page
      .locator('.sheet img')
      .evaluate((img: HTMLImageElement) => [img.src, img.naturalWidth > 1000, img.naturalHeight > img.naturalWidth]);
  const one = await shown();
  expect(one.slice(1)).toEqual([true, true]);
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Page 2 of 2' })).toBeVisible();
  expect((await shown())[0]).not.toBe(one[0]);
  // The second field stands at the bottom: the page moves until it is seen.
  await expect(page.locator('.mark.chosen')).toBeInViewport({ ratio: 1 });
  await expect(problems(page)).toHaveCount(0);
});

test('answers that are not downloaded are not lost by accident', async ({ page }) => {
  const first = text('first.json', {
    fields: [
      { name: 'Total', value: '1', confidence: 0.2 },
      { name: 'Tax', value: '2', confidence: 0.2 },
    ],
  });
  const second = text('second.json', { Other: 'x' });
  const asked: string[] = [];
  let answer = false;
  page.on('dialog', (dialog) => (asked.push(dialog.type()), answer ? dialog.accept() : dialog.dismiss()));
  await choose(page, first);
  await expect(page.getByText('Open: first.json')).toBeVisible();
  // Nothing answered yet: nothing is asked.
  await choose(page, { ...first, name: 'again.json' });
  await expect(page.getByText('Open: again.json')).toBeVisible();
  expect(asked).toEqual([]);
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
  await choose(page, second);
  // The page reads the file before it asks.
  await expect.poll(() => asked).toEqual(['confirm']);
  await expect(page.locator('.record li')).toHaveCount(1);
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => asked).toEqual(['confirm', 'beforeunload']);
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download JSON' }).click()]);
  answer = true;
  await choose(page, second);
  await expect(page.getByText('Open: second.json')).toBeVisible();
  expect(asked).toHaveLength(2);
  // The new answers are not downloaded either.
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
  await choose(page, first);
  await expect(page.getByText('Open: first.json')).toBeVisible();
  expect(asked).toEqual(['confirm', 'beforeunload', 'confirm']);
});

test('a page that was there first stays for the result, and goes when another result comes', async ({ page }) => {
  // Without a type, as some systems give it: the first bytes say what it is.
  await choose(page, { name: 'scan', mimeType: '', buffer: readFileSync('public/forms/survey.webp') });
  await expect(page.getByText('Now add the JSON of your software.')).toBeVisible();
  await choose(page, text('one.json', { A: '1' }));
  await expect(page.locator('.sheet img')).toBeVisible();
  await choose(page, text('two.json', { B: '2' }));
  await expect(page.getByText('Open: two.json')).toBeVisible();
  await expect(page.locator('.sheet img')).toHaveCount(0);
});

test('a page turned or cut in another way than the one the reader saw is pointed out', async ({ page }) => {
  const scan = { name: 'scan.webp', mimeType: 'image/webp', buffer: readFileSync('public/forms/survey.webp') };
  const openAs = (width: number, height: number) =>
    choose(page, [
      scan,
      text('one.json', { pages: [{ width, height }], fields: [{ name: 'A', value: '1', page: 1 }] }),
    ]);
  await openAs(8.5, 11);
  await expect(page.locator('.sheet img')).toBeVisible();
  await expect(problems(page)).toHaveCount(0);
  await openAs(11, 8.5);
  await expect(problems(page)).toContainText('Page 1 has another shape than the page your software saw');
  await openAs(8.5, 11);
  await expect(problems(page)).toHaveCount(0);
  await openAs(595, 842);
  await expect(problems(page)).toContainText('Page 1 has another shape');
});

test('two results at once: the last one is opened, and it says so', async ({ page }) => {
  await choose(page, [text('a.json', { A: '1' }), text('b.json', { B: '2' })]);
  await expect(problems(page)).toHaveText('a.json was not opened: one result at a time.');
  await expect(page.getByRole('heading', { level: 3 })).toHaveText('B');
});

test('files can be dropped', async ({ page }) => {
  const data = await page.evaluateHandle(() => {
    const all = new DataTransfer();
    all.items.add(new File(['{"Total": "12.00"}'], 'dropped.json'));
    return all;
  });
  await page.locator('.drop').dispatchEvent('drop', { dataTransfer: data });
  await expect(page.getByText('Open: dropped.json')).toBeVisible();
});

test('a long result shows the first fields, and more when asked', async ({ page }) => {
  const many = Object.fromEntries(Array.from({ length: 450 }, (_, i) => [`Field ${i + 1}`, 'x']));
  await choose(page, text('many.json', many));
  await expect(page.locator('.fields > ol').first().locator('> li')).toHaveCount(200);
  await page.getByRole('button', { name: 'Show 200 more' }).click();
  await expect(page.locator('.fields > ol').first().locator('> li')).toHaveCount(400);
});

test('with 10,000 words the box still answers at once', async ({ page }) => {
  await choose(
    page,
    text('words.json', Object.fromEntries(Array.from({ length: 10_000 }, (_, i) => [`Word ${i}`, 'x']))),
  );
  await expect(desk(page)).toBeVisible();
  const slowest = await page.getByLabel('What does it say?').evaluate(async (box: HTMLInputElement) => {
    const times = [];
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    for (let n = 0; n < 10; n++) {
      const start = performance.now();
      set.call(box, 'x'.repeat(n + 2));
      box.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((done) => setTimeout(done));
      times.push(performance.now() - start);
    }
    return times.sort((a, b) => a - b)[5]!;
  });
  console.log(`  a letter takes ${slowest.toFixed()} ms`);
  expect(slowest).toBeLessThan(100);
});

test('the official samples open', async ({ page }) => {
  const names = readdirSync('tests/samples').filter((name) => /\.(json|tsv)$/.test(name));
  expect(names.length).toBeGreaterThan(4);
  for (const name of names) {
    await choose(page, sample(name));
    if (name === 'azure-old.json') {
      await expect(problems(page)).toContainText('azure-old.json: ');
      continue;
    }
    await expect(page.getByText(`Open: ${name}`), name).toBeVisible();
    await expect(problems(page), name).toHaveCount(0);
  }
});

test('the threshold page counts what is pasted, and says which lines it did not understand', async ({ page }) => {
  await page.goto('./threshold/');
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  await expect(page.getByText('54 fields, 26 wrong.')).toBeVisible();
  await page.getByLabel(/Your fields/).fill('sure,result\n95 %, right\n85 %, wrong\nabc 5\n40 %, wrong');
  await expect(page.getByText('3 fields, 2 wrong. Not understood: line 4.')).toBeVisible();
  await expect(page.getByRole('row', { name: '80 % 1 of 3 (33 %) 1 of 2 (50 %)' })).toBeVisible();
  await expect(page.getByText('Only 2 of these 3 fields are wrong.')).toBeVisible();
  await page.getByRole('button', { name: 'Back to the example' }).click();
  await expect(page.getByText('54 fields, 26 wrong.')).toBeVisible();
});

test('the threshold page works out each kind for itself, when there is enough of it', async ({ page }) => {
  await page.goto('./threshold/');
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  await expect(page.getByText('Too few for a limit of their own:')).toContainText('code (');
  await expect(page.getByRole('table')).toHaveCount(1);
  const codes = Array.from({ length: 60 }, (_, i) => (i < 40 ? '0.92, right, code' : '0.7, wrong, code'));
  await page.getByLabel(/Your fields/).fill([...codes, '0.96, right, date', '0.5, wrong, date'].join('\n'));
  const table = page.getByRole('table', { name: 'Only code' });
  await expect(table.getByRole('row', { name: '80 % 20 of 60 (33 %) 0 of 20 (0 %)' })).toBeVisible();
  await expect(table.getByRole('row', { name: '95 % 60 of 60 (100 %) 0 of 20 (0 %)' })).toBeVisible();
  await expect(page.getByText('Too few for a limit of their own: date (2, 1 wrong).')).toBeVisible();
});
