// Makes the six demo forms and reads them with Tesseract, on this computer. node scripts/make-forms.mjs
// Everything on the forms is made up. What was read is what Tesseract read: nothing is corrected or invented here.
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createWorker } from 'tesseract.js';

const root = new URL('..', import.meta.url);
const font = (family, name) =>
  `@font-face{font-family:'${family}';src:url(data:font/woff2;base64,${readFileSync(new URL(`node_modules/@fontsource/${name}/files/${name}-latin-400-normal.woff2`, root)).toString('base64')})}`;
const fonts = [
  font('Pen', 'caveat'),
  font('Marker', 'kalam'),
  font('Quick', 'homemade-apple'),
  font('Type', 'courier-prime'),
].join('');

// [name of the field, what is written there, with what, how many columns wide it is]
const forms = {
  'delivery-note': [
    'Delivery note',
    'Northfield Paper (made up)',
    [
      ['Delivery note no.', 'DN-20417', 'Type', 1],
      ['Order no.', 'PO-7731', 'Type', 1],
      ['Receiver', 'Sam Rehman', 'Marker', 2],
      // Two dates in one: 3 April and 4 March.
      ['Parcels', '24', 'Pen', 1],
      ['Delivered on', '03/04/2026', 'Marker', 1],
      ['Goods', 'Copy paper A4', 'Type', 1],
      ['Weight', '62.5 kg', 'Type', 1],
      ['Signature', 'S. Rehman', 'Quick', 1],
      ['Time', '09:40', 'Marker', 1],
      ['Carrier', 'Blue Van Couriers', 'Type', 1],
      ['Route', 'North 7', 'Type', 1],
    ],
  ],
  'sign-up-sheet': [
    'Sign-up sheet: first aid course',
    'Harbour Hall (made up)',
    [
      ['Name 1', 'Lena Brandt', 'Pen', 1],
      ['Email 1', 'lena.brandt@example.com', 'Marker', 1],
      ['Name 2', 'Tomás Rivera', 'Marker', 1],
      ['Email 2', 't.rivera@example.org', 'Pen', 1],
      ['Name 3', 'Aisha Noor', 'Quick', 1],
      ['Email 3', 'aisha@example.net', 'Quick', 1],
      ['Name 4', 'Jon Pike', 'Pen', 1],
      ['Email 4', 'jonpike77@example.com', 'Pen', 1],
      ['Course date', '9 Jan 2027', 'Type', 1],
      ['Places left', '6', 'Marker', 1],
    ],
  ],
  'lab-request': [
    'Laboratory request',
    'Riverside Practice (made up)',
    [
      ['Request no.', 'R 88-1403', 'Type', 1],
      ['Date of birth', '03/04/1988', 'Pen', 1],
      ['Patient', 'Example, Rosa', 'Marker', 2],
      ['Tests', 'Ferritin, TSH, HbA1c', 'Pen', 2],
      ['Sample taken', '11 Nov 2026, 08:15', 'Marker', 1],
      ['Fasting', 'yes', 'Quick', 1],
      ['Medicine', 'Levothyroxine 75 mcg', 'Quick', 2],
      ['Room', '12', 'Type', 1],
      ['Signed', 'Dr. Sample', 'Quick', 1],
    ],
  ],
  invoice: [
    'Invoice',
    'Alder & Finch Joinery (made up)',
    [
      ['Invoice no.', '2026-0193', 'Type', 1],
      ['Invoice date', '2 Dec 2026', 'Type', 1],
      ['Bill to', 'Kestrel Books, 8 Quay Street', 'Type', 2],
      ['Work done', 'Two oak shelves, fitted', 'Marker', 2],
      ['Hours', '7.5', 'Pen', 1],
      ['Net amount', '612.00', 'Type', 1],
      ['VAT 20 %', '122.40', 'Type', 1],
      ['Total', '734.40', 'Marker', 1],
      ['Pay by', '16 Dec 2026', 'Pen', 1],
      ['Reference', 'AF-193-KB', 'Pen', 1],
    ],
  ],
  'repair-ticket': [
    'Repair ticket',
    'Corner Cycle Workshop (made up)',
    [
      ['Ticket', '5512', 'Type', 1],
      ['Brought in', '27/11/26', 'Pen', 1],
      ['Customer', 'Priya Example', 'Marker', 1],
      ['Phone', '020 7946 0958', 'Pen', 1],
      ['Bicycle', 'Blue touring bike, 54 cm', 'Pen', 2],
      ['Frame number', 'WTU 271 QK 0815', 'Marker', 2],
      ['Fault', 'Rear brake rubs, chain skips', 'Quick', 2],
      ['Agreed price', '65.00', 'Marker', 1],
      ['Ready on', '1 Dec', 'Quick', 1],
    ],
  ],
  survey: [
    'Visitor survey',
    'Museum of Small Things (made up)',
    [
      ['Day of visit', 'Sunday', 'Marker', 1],
      ['People in your group', '3', 'Pen', 1],
      ['How did you hear of us?', 'from a friend', 'Pen', 2],
      ['Favourite room', 'The button room', 'Marker', 2],
      ['What was missing?', 'More places to sit down', 'Quick', 2],
      ['Marks from 1 to 10', '8', 'Pen', 1],
      ['Come again?', 'maybe', 'Quick', 1],
      ['Age', '41', 'Marker', 1],
      ['Postcode', 'BA13 4QZ', 'Pen', 1],
    ],
  ],
};

const page = ([title, from, rows], seed) => `<!doctype html><meta charset=utf-8><style>${fonts}
body{margin:0;background:#fff}main{box-sizing:border-box;width:900px;height:1160px;padding:64px 70px;font:19px Arial,sans-serif;color:#222;background:#fbfaf5;transform:rotate(${[0.1, -0.3, 0.2, -0.15, 0.4, -0.35][seed]}deg) scale(1.01)}
h1{margin:0 0 4px;font-size:38px}.from{margin:0 0 34px;font-size:19px}dl{display:grid;grid-template-columns:1fr 1fr;gap:30px 34px;margin:0}
.wide{grid-column:span 2}dt{font-size:17px;margin-bottom:5px}dd{margin:0;height:52px;padding:0 10px;border-bottom:2px solid #777;line-height:52px;white-space:nowrap;color:#1d2a66}
.Type{font-family:Type;font-size:27px;color:#222}.Pen{font-family:Pen;font-size:37px}.Marker{font-family:Marker;font-size:29px}.Quick{font-family:Quick;font-size:24px}
.note{margin-top:44px;font-size:16px;color:#555}</style>
<main><h1>${title}</h1><p class=from>${from}</p><dl>${rows.map(([name, value, pen, wide]) => `<div class="${wide === 2 ? 'wide' : ''}"><dt>${name}</dt><dd class=${pen}>${value}</dd></div>`).join('')}</dl><p class=note>Made-up form for a demo. No real person, company or order.</p></main>`;

/** Grey spots and a light shadow, the same ones every time. */
const wear = ([seed, spots]) => {
  let n = seed * 7919 + 17;
  const next = () => (n = (n * 48271) % 2147483647) / 2147483647;
  const sheet = document.createElement('canvas');
  Object.assign(sheet, { width: 1800, height: 2320 });
  sheet.style.cssText = 'position:absolute;inset:0;width:900px;height:1160px';
  const pen = sheet.getContext('2d');
  for (let i = 0; i < spots; i++) {
    pen.fillStyle = `rgba(60,60,60,${next() * 0.4})`;
    pen.fillRect(next() * 1800, next() * 2320, 1 + next() * 2.5, 1 + next() * 2.5);
  }
  const shade = pen.createLinearGradient(0, 0, 1800, 700);
  shade.addColorStop(0, 'rgba(40,40,40,.16)');
  shade.addColorStop(0.5, 'rgba(40,40,40,0)');
  pen.fillStyle = shade;
  pen.fillRect(0, 0, 1800, 2320);
  document.body.append(sheet);
};

const small = async (png) => {
  const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: 1100, height: Math.round((1100 * picture.height) / picture.width) });
  canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', 0.62).split(',')[1];
};

mkdirSync(new URL('public/forms', root), { recursive: true });
mkdirSync(new URL('src/demo', root), { recursive: true });
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 900, height: 1160 }, deviceScaleFactor: 2 });
const worker = await createWorker('eng');
const demo = [];
for (const [i, [id, form]] of Object.entries(forms).entries()) {
  await tab.setContent(page(form, i));
  await tab.evaluate(() => document.fonts.ready);
  const places = await tab.$$eval('dd', (all) => all.map((dd) => dd.getBoundingClientRect().toJSON()));
  // The first sheet is a clean one, the others have been in a bag.
  await tab.evaluate(wear, [i + 1, i ? 5200 : 600]);
  const png = await tab.screenshot();
  const { data } = await worker.recognize(png, {}, { blocks: true, tsv: true });
  const found = data.blocks
    .flatMap((b) => b.paragraphs)
    .flatMap((p) => p.lines)
    .flatMap((l) => l.words);
  const fields = form[2].map(([name], f) => {
    const { left, right, top, bottom } = places[f];
    // The words whose middle is on the line of this field, from left to right.
    const here = found
      .filter(({ bbox: b }) => {
        const [x, y] = [(b.x0 + b.x1) / 4, (b.y0 + b.y1) / 4];
        return x > left && x < right && y > top - 4 && y < bottom + 4;
      })
      .sort((a, b) => a.bbox.x0 - b.bbox.x0);
    const box = { x: left / 900, y: top / 1160, w: (right - left) / 900, h: (bottom - top) / 1160 };
    for (const key in box) box[key] = +Math.min(1, box[key]).toFixed(4);
    // As sure as its worst word. No word found: there is no number, and none is made up.
    const confidence = here.length ? +(Math.min(...here.map((w) => w.confidence)) / 100).toFixed(4) : null;
    return { name, value: here.map((w) => w.text).join(' '), confidence, page: 1, box };
  });
  writeFileSync(
    new URL(`public/forms/${id}.webp`, root),
    Buffer.from(await tab.evaluate(small, png.toString('base64')), 'base64'),
  );
  demo.push({
    id,
    title: form[0],
    pages: [{ width: 900, height: 1160 }],
    fields,
    written: form[2].map(([, value]) => value),
  });
  if (id === 'delivery-note') {
    const words = (word) => ({ text: word.text, confidence: word.confidence, bbox: word.bbox });
    const blocks = data.blocks.map((b) => ({
      paragraphs: b.paragraphs.map((p) => ({ lines: p.lines.map((l) => ({ words: l.words.map(words) })) })),
    }));
    writeFileSync(
      new URL('tests/samples/tesseract.json', root),
      JSON.stringify({ text: data.text, confidence: data.confidence, blocks }, null, 1) + '\n',
    );
    writeFileSync(
      new URL('tests/samples/tesseract.tsv', root),
      'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n' + data.tsv,
    );
  }
  console.log(id);
  fields.forEach((f, n) =>
    console.log(
      ' ',
      f.value === form[2][n][1] ? 'right' : 'WRONG',
      String(f.confidence).padEnd(7),
      f.name,
      '|',
      form[2][n][1],
      '|',
      f.value,
    ),
  );
}
// Shown second: it has the best mistake. It is made last, because the wear of a sheet depends on its turn.
demo.splice(1, 0, demo.pop());
writeFileSync(
  new URL('src/demo/forms.json', root),
  JSON.stringify(
    {
      reader: `Tesseract (tesseract.js ${JSON.parse(readFileSync(new URL('node_modules/tesseract.js/package.json', root))).version})`,
      forms: demo,
    },
    null,
    1,
  ) + '\n',
);
await worker.terminate();
await browser.close();
