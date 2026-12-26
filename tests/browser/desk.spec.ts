import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fits } from './fits.ts';

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const input = (page: Page) => page.getByLabel('What does it say?');
const desk = (page: Page) => page.getByRole('region', { name: 'Review desk' });
const record = (page: Page) => page.locator('.record li');

async function open(page: Page, answer = '3 April 2026') {
  await page.goto('./');
  await page.waitForFunction(() => window.ready);
  await button(page, answer).click();
  await expect(page.getByRole('region', { name: 'Review desk' })).toBeVisible();
}
async function download(page: Page, name: string) {
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, name).click()]);
  return readFileSync(await file.path(), 'utf8');
}

test('the first answer opens the desk, and "back" leads where the visitor came from', async ({ page }) => {
  await page.goto('./threshold/');
  await page.getByRole('link', { name: 'Review Desk' }).click();
  await page.waitForFunction(() => window.ready);
  await button(page, '4 March 2026').click();
  await expect(record(page)).toHaveText([
    /Person 1, Delivered on: corrected, from “?03\/04\/2026”? to “?4 March 2026”?/,
  ]);
  await expect(page.getByRole('heading', { level: 3 })).toHaveText('Receiver');
  await input(page).press('Enter');
  await expect(record(page)).toHaveCount(2);
  await page.goBack();
  await expect(page).toHaveURL(/\/threshold\/$/);
});

test('"Can\'t read it" on the first screen is an answer too', async ({ page }) => {
  await open(page, "Can't read it");
  await expect(record(page)).toHaveText([/Delivered on: can't be read/]);
});

test('below the first screen: the pictures show what the desk takes in and gives out', async ({ page }) => {
  await open(page);
  // The desk is open, and the lower part is still there.
  const [before, after] = (await page.locator('.steps pre').allTextContents()).map((text) => JSON.parse(text));
  const demo: { name: string; value: string; confidence: number }[] = JSON.parse(
    readFileSync('src/demo/forms.json', 'utf8'),
  ).forms[0].fields;
  expect(demo.find(({ name }) => name === before.name)).toMatchObject(before);
  const given = JSON.parse(await download(page, 'Download JSON')).fields;
  const { checked_at, ...rest } = after;
  const out = given.find(({ name }: { name: string }) => name === after.name);
  expect(out).toMatchObject(rest);
  // Another time, in the same form.
  expect(out.checked_at.replace(/\d/g, '0')).toBe(checked_at.replace(/\d/g, '0'));
  // Every example of who is asked is a field of this form, with its own number.
  const examples = await page.locator('.who li > span:last-child').allTextContents();
  expect(examples).toHaveLength(4);
  expect(examples.filter((text) => /\d\s% sure/.test(text))).toHaveLength(2);
  for (const text of examples) {
    const field = demo.find(({ name, value }) => text.trim().startsWith(value) && text.includes(`${name}: `));
    expect(field, text).toBeDefined();
    const sure = text.match(/(\d+)\s% sure/);
    if (sure) expect(+sure[1]!, text).toBe(Math.round(field!.confidence * 100));
  }
  await expect(page.locator('.missed h2')).toHaveText('The software was 89 % sure of 29. The paper says 24.');
  // The strong amber is for the answers only.
  const amber = await page.locator('.more').evaluateAll((all) => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.background = 'var(--doubt)';
    const strong = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return all
      .flatMap((part) => [...part.querySelectorAll('*')])
      .filter((e) => getComputedStyle(e).backgroundColor === strong).length;
  });
  expect(amber).toBe(0);
});

test('a press before the script is there is not lost', async ({ page }) => {
  let go = () => {};
  const wait = new Promise<void>((done) => (go = done));
  await page.route('**/_astro/*.js', async (route) => (await wait, route.continue()));
  await page.goto('./', { waitUntil: 'commit' });
  await button(page, '3 April 2026').click();
  await expect(page.getByRole('region', { name: 'Review desk' })).toHaveCount(0);
  go();
  await expect(record(page)).toHaveText([/Delivered on: corrected/]);
});

test("accept, correct, can't read, spot check, and what is downloaded", async ({ page }) => {
  await open(page);
  await expect(page.getByRole('heading', { name: '5 fields need a person, 1 done' })).toBeVisible();
  await expect(desk(page).getByText('The software was 64 % sure.', { exact: true })).toBeVisible();
  await expect(input(page)).toBeFocused();

  // Before anything is finished: what waits has no value in the file.
  const early = JSON.parse(await download(page, 'Download JSON'));
  expect(early.fields.find((f: { name: string }) => f.name === 'Signature')).toMatchObject({
    value: null,
    state: 'waits for a person',
    read: 'A. Leman',
  });
  await expect(page.getByText('4 fields still wait.')).toBeVisible();

  await input(page).press('Enter');
  await expect(page.getByRole('status')).toHaveText('Receiver: accepted.');
  await expect(page.getByRole('heading', { level: 3 })).toHaveText('Parcels');
  await expect(desk(page).locator('.why')).toHaveText('Spot check. The software was 89 % sure.');
  await expect(input(page)).toHaveValue('29');
  await page.keyboard.type('24');
  await expect(button(page, 'Save correction')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('Parcels: corrected to 24.');
  await expect(page.getByText('Spot checks: 1 looked at, 1 was wrong.')).toContainText(
    'The software was sure and still wrong',
  );

  await expect(page.getByRole('heading', { level: 3 })).toHaveText('Signature');
  await button(page, "Can't read it").click();
  await expect(desk(page).getByText('This is not a time.', { exact: true })).toBeVisible();
  // The wrong guess of the reader is not shown as if it were the value.
  await expect(button(page, /^Signature no value/)).toBeVisible();
  await page.keyboard.type('09:40');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Nothing is left to check.')).toBeFocused();
  await expect(page.locator('.desk').getByText(/still wait/)).toHaveCount(0);

  const file = JSON.parse(await download(page, 'Download JSON'));
  const fields = Object.fromEntries(
    file.fields.map((f: { name: string; value: string; state: string }) => [f.name, [f.value, f.state]]),
  );
  expect(fields).toMatchObject({
    Receiver: ['Sam Rehman', 'accepted'],
    Parcels: ['24', 'corrected'],
    'Delivered on': ['3 April 2026', 'corrected'],
    Signature: [null, "can't be read"],
    Time: ['09:40', 'corrected'],
    Weight: ['62.5 kg', 'not checked by a person'],
  });
  expect(file.spot_checks).toEqual({ looked_at: 1, wrong: 1 });
  expect(file.changes).toHaveLength(5);
  const csv = await download(page, 'Download CSV');
  expect(csv.split('\r\n')[4]).toMatch(/^Parcels,number,24,corrected,spot check,29,0\.89,Person 1,/);
});

test('an answer can be changed, and both stay in the record', async ({ page }) => {
  await open(page);
  await button(page, /^Delivered on/).click();
  await button(page, '4 March 2026').click();
  await expect(record(page)).toHaveCount(2);
  await expect(button(page, /^Delivered on 4 March 2026/)).toBeVisible();

  // Looking at it again and pressing Enter keeps the correction, and writes nothing down.
  await button(page, /^Delivered on/).click();
  await expect(input(page)).toHaveValue('4 March 2026');
  await expect(page.getByText('corrected by Person 1')).toBeVisible();
  await expect(button(page, 'Keep it')).toBeVisible();
  await input(page).press('Enter');
  await expect(page.getByRole('status')).toHaveText('Delivered on: no change.');
  await expect(record(page)).toHaveCount(2);
  await expect(page.getByRole('heading', { level: 3 })).toHaveText('Signature');
});

test('two people: not done after one, not done by the same person, done when they agree', async ({ page }) => {
  await open(page);
  await button(page, /^Weight/).click();
  await page.getByText('Set up this field').click();
  await page.getByLabel('Two people have to check this field').check();
  await input(page).press('Enter');
  await expect(page.getByRole('status')).toHaveText('Weight: accepted. A second person has to check it too.');
  await expect(button(page, /^Weight/)).toContainText('waits for a second person');

  // The rest, by the same person.
  for (let n = 0; n < 4; n++) await input(page).press('Enter');
  await expect(page.getByText('1 field waits for a second person.')).toBeVisible();
  // The place for the name has opened by itself.
  await page.getByLabel('Checked by').fill('Person 2');
  await button(page, /^Weight/).click();
  await expect(page.getByText('You do not see the answer')).toBeVisible();
  await expect(input(page)).toHaveValue('62.5 kg');
  await input(page).fill('52.5 kg');
  await input(page).press('Enter');
  await expect(page.getByRole('status')).toHaveText('Weight: corrected to 52.5 kg. The two answers differ.');
  await expect(page.getByText('The answers differ: Person 1: 62.5 kg, Person 2: 52.5 kg.')).toBeVisible();
  await input(page).fill('62.5 kg');
  await input(page).press('Enter');
  await expect(page.getByText('Nothing is left to check.')).toBeVisible();
  const { fields } = JSON.parse(await download(page, 'Download JSON'));
  expect(fields.find((f: { name: string }) => f.name === 'Weight')).toMatchObject({
    value: '62.5 kg',
    checked_by: ['Person 1', 'Person 2'],
  });
});

test('the limit, the spot checks and the kind of a field decide who is asked', async ({ page }) => {
  await open(page);
  await page.getByText('Person 1 checks everything below 80 %').click();
  await page.getByLabel('A person checks everything below').fill('90');
  await expect(page.getByRole('heading', { name: '7 fields need a person, 1 done' })).toBeVisible();
  await page.getByLabel('A person checks everything below').fill('');
  await expect(page.getByRole('heading', { name: '11 fields need a person, 1 done' })).toBeVisible();
  await page.getByLabel('A person checks everything below').fill('0');
  await page.getByLabel('Spot checks').selectOption('0');
  // The date can be read both ways, and 09:90 is no time.
  await expect(page.getByRole('heading', { name: '2 fields need a person, 1 done' })).toBeVisible();
  await button(page, /^Weight/).click();
  await page.getByText('Set up this field').click();
  await page.getByLabel('This field is').selectOption('number');
  await expect(desk(page).getByText('This is not a number.', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '3 fields need a person, 1 done' })).toBeVisible();
});

test('a kind of field can have a limit of its own', async ({ page }) => {
  await open(page);
  await page.locator('.settings summary').click();
  await page.getByLabel('A person checks everything below').fill('90');
  // The two codes, read right at 87 %, go to a person now. With a limit of their own they do not.
  await expect(page.getByRole('heading', { name: '7 fields need a person, 1 done' })).toBeVisible();
  await page.getByLabel('code', { exact: true }).fill('85');
  await expect(page.getByRole('heading', { name: '5 fields need a person, 1 done' })).toBeVisible();
  const file = JSON.parse(await download(page, 'Download JSON'));
  expect([file.limit, file.limits]).toEqual([0.9, { code: 0.85 }]);
});

test('what was not found is asked for, also when the reader says nothing about it', async ({ page }) => {
  await open(page);
  await page.getByLabel(/^Form/).selectOption('Visitor survey');
  await expect(button(page, /^What was missing\? not found/)).toBeVisible();
  await button(page, /^Come again/).click();
  await expect(page.getByText('Not found. Type what it says.')).toBeVisible();
  await expect(button(page, "It's empty")).toBeVisible();
  await input(page).fill('maybe');
  await input(page).press('Enter');
  await expect(button(page, /^Come again\? maybe/)).toBeVisible();

  await page.locator('.settings summary').click();
  await page.getByLabel(/^Fields that have to be there/).fill('Age\nTicket number');
  await page.getByLabel('Checked by').click();
  await button(page, /^Ticket number not found/).click();
  await input(page).fill('A-17');
  await input(page).press('Enter');
  // Taken off the list again: the answer stays, in the desk and in the file.
  await page.getByLabel(/^Fields that have to be there/).fill('');
  await page.getByLabel('Checked by').click();
  const { fields } = JSON.parse(await download(page, 'Download JSON'));
  expect(fields.filter((f: { name: string }) => f.name === 'Ticket number')).toMatchObject([
    { value: 'A-17', state: 'corrected', read: '' },
  ]);
  expect(fields.filter((f: { name: string }) => f.name === 'Age')).toHaveLength(1);
});

test('another form starts from the beginning', async ({ page }) => {
  await open(page);
  await page.getByLabel(/^Form/).selectOption('Visitor survey');
  await expect(page.getByText('Nothing yet.')).toBeVisible();
  await expect(page.locator('.intro')).toContainText('The form is made up.');
  await expect(page.locator('.intro')).not.toContainText('this one was chosen');
  await expect(button(page, /^Age al/)).toBeVisible();
});

test('choosing a field shows its place, on the page and in the list', async ({ page }) => {
  await open(page);
  const mark = page.locator('.mark.chosen');
  const place = async () => {
    const [sheet, box] = [(await page.locator('.sheet').boundingBox())!, (await mark.boundingBox())!];
    return (box.y - sheet.y) / sheet.height;
  };
  const { fields } = JSON.parse(readFileSync('src/demo/forms.json', 'utf8')).forms[0];
  const y = (name: string) => fields.find((f: { name: string }) => f.name === name).box.y;
  expect(await place()).toBeCloseTo(y('Receiver'), 2);
  await button(page, /^Carrier/).click();
  await expect(mark).toBeInViewport({ ratio: 1 });
  expect(await place()).toBeCloseTo(y('Carrier'), 2);
  // A press on the page chooses the field in the list.
  await page.locator('.mark').first().click();
  await expect(page.getByRole('heading', { level: 3 })).toHaveText('Delivery note no.');
});

test('with the keyboard only, from the first screen to the end', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => window.ready);
  const tabTo = async (name: string) => {
    for (let n = 0; n < 15; n++) {
      await page.keyboard.press('Tab');
      if ((await page.evaluate(() => document.activeElement?.textContent)) === name) return;
    }
    throw new Error(`Tab never reached "${name}"`);
  };
  await tabTo("Can't read it");
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('24');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 3 })).toHaveText('Signature');
  await tabTo("Can't read it");
  await page.keyboard.press('Enter');
  await expect(input(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Nothing is left to check.')).toBeFocused();
  await expect(record(page)).toHaveCount(5);
});

test('no answer looks preferred, on the first screen and in the desk', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // Or a button that the mouse has just left is still fading.
  const looks = () =>
    page.locator('.hero .answers button, .card .answers button').evaluateAll((buttons) =>
      (buttons as HTMLElement[]).map((button) => {
        const { backgroundColor, color, borderColor, fontWeight, fontSize, textDecorationLine } =
          getComputedStyle(button);
        // On the first screen they are also of one size.
        const size = button.closest('.hero') ? [button.offsetWidth, button.offsetHeight].join(' x ') : '';
        return [backgroundColor, color, borderColor, fontWeight, fontSize, textDecorationLine, size].join();
      }),
    );
  const same = async (count: number) => {
    await page.mouse.move(0, 0);
    await expect(page.locator('.hero .answers button, .card .answers button')).toHaveCount(count);
    const [first, ...others] = await looks();
    expect(others).toEqual(others.map(() => first));
  };
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('./');
    await same(3);
  }
  await open(page);
  await same(2);
  // The date that can be read both ways: both dates, as it is written, and "can't read it".
  await page.getByLabel(/^Form/).selectOption('Visitor survey');
  await page.getByLabel(/^Form/).selectOption('Delivery note');
  await button(page, /^Delivered on/).click();
  await same(4);
});

test('light for everyone, also when the computer is set to dark', async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const counter = await context.newPage();
  /** The share of dark dots in a picture of the window, text and buttons included. */
  const dark = async () => {
    const picture = (await page.screenshot()).toString('base64');
    return counter.evaluate(async (data) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const element = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
      const canvas = element.getContext('2d')!;
      canvas.drawImage(bitmap, 0, 0);
      const dots = canvas.getImageData(0, 0, bitmap.width, bitmap.height).data;
      let count = 0;
      for (let i = 0; i < dots.length; i += 4) if (dots[i]! + dots[i + 1]! + dots[i + 2]! < 300) count++;
      return count / (dots.length / 4);
    }, picture);
  };
  for (const path of ['/', '/viewer/', '/threshold/']) {
    await page.goto(`.${path}`);
    expect(await dark(), path).toBeLessThan(0.05);
  }
  await open(page);
  expect(await dark(), 'desk').toBeLessThan(0.05);
});

test('the first screen: the marked field, the question and the answers, without scrolling', async ({ page }) => {
  for (const [width, height] of [
    [1440, 900],
    [1366, 650],
    [1000, 700],
    [768, 1024],
    [360, 740],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('./');
    for (const name of ['3 April 2026', '4 March 2026', "Can't read it"])
      await expect(button(page, name), `${name} at ${width}`).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.mark'), `the marked field at ${width}`).toBeInViewport({ ratio: 1 });
  }
});

test('the typeface is one file from our own address, and the header is one row on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('./');
  const own = new URL(page.url()).origin;
  await page.waitForLoadState('networkidle');
  const asked = await page.evaluate(() => performance.getEntriesByType('resource').map(({ name }) => name));
  expect(asked.filter((url) => url.includes('.woff2'))).toHaveLength(1);
  expect(asked.filter((url) => !url.startsWith(own))).toEqual([]);
  expect(await page.evaluate(() => document.fonts.check('16px "Atkinson Hyperlegible Next Variable"'))).toBe(true);
  const brand = (await page.getByRole('link', { name: 'Review Desk' }).boundingBox())!;
  const last = (await page
    .getByRole('link', { name: /^When to ask/ })
    .first()
    .boundingBox())!;
  expect(Math.abs(brand.y + brand.height / 2 - last.y - last.height / 2)).toBeLessThan(4);
});

test('on a phone: the answers are on the first screen, the page stays on top, no keyboard jumps up', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto('./');
  await page.waitForFunction(() => window.ready);
  for (const name of ['3 April 2026', '4 March 2026', "Can't read it"])
    await expect(button(page, name)).toBeInViewport({ ratio: 1 });
  await button(page, '3 April 2026').tap();
  // From the last field it goes on with the first one, further up. That must not end up behind the page.
  await button(page, /^Time/).tap();
  for (const next of ['Time', 'Receiver', 'Parcels', 'Signature']) {
    const heading = page.getByRole('heading', { level: 3, name: next });
    await expect(heading).toBeFocused();
    await expect(page.locator('.mark.chosen')).toBeInViewport({ ratio: 1 });
    const [paper, card] = [(await page.locator('.paper').boundingBox())!, (await heading.boundingBox())!];
    expect(paper.y).toBeGreaterThanOrEqual(0);
    expect(card.y).toBeGreaterThanOrEqual(paper.y + paper.height);
    const accept = button(page, 'Accept');
    await expect(accept).toBeInViewport({ ratio: 1 });
    await accept.tap();
  }
  await expect(page.getByText('Nothing is left to check.')).toBeInViewport();
  await context.close();
});

test('320 px: nothing is cut off, nothing scrolls sideways', async ({ page }) => fits(page, 320));

test('no fault that axe can find', async ({ page }) => {
  const check = async (where: string) => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`),
      where,
    ).toEqual([]);
  };
  for (const path of ['/', '/viewer/', '/threshold/', '/404.html']) {
    await page.goto(`.${path}`);
    await check(path);
  }
  await open(page);
  await page.locator('.settings summary').click();
  await page.getByText('Set up this field').click();
  await check('desk');
  await button(page, /^Delivered on/).click();
  await check('done');
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the pages say what they are', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      "Your AI reads the document. A person checks only what it wasn't sure about.",
    );
    await page.goto('./viewer/');
    await expect(page.locator('noscript p')).toBeVisible();
    await page.goto('./threshold/');
    await expect(page.getByRole('row', { name: '80 % 28 of 54 (52 %) 4 of 26 (15 %)' })).toBeVisible();
  });
});
