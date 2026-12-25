// The word in every file as PDF.js gives it. node pdfjs.mjs <folder> -> JSON on the screen
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const out = {};
for (const file of readdirSync(process.argv[2]).filter((f) => f.endsWith('.pdf'))) {
  const pdf = await getDocument({ data: new Uint8Array(readFileSync(join(process.argv[2], file))), verbosity: 0 })
    .promise;
  const page = await pdf.getPage(1);
  const view = page.getViewport({ scale: 1 });
  const word = (await page.getTextContent()).items.find((item) => item.str === 'INV-4711');
  const [x, y] = word.transform.slice(4);
  // The word is written upright in the file, so its place is x to x + width and y to y + height, counted from below.
  const corners = [x, y, x + word.width, y + word.height];
  const [a, b] = [
    view.convertToViewportPoint(corners[0], corners[1]),
    view.convertToViewportPoint(corners[2], corners[3]),
  ];
  const [xs, ys] = [0, 1].map((i) => [a[i], b[i]].sort((m, n) => m - n));
  out[file.slice(0, -4)] = [
    [x / view.width, 1 - corners[3] / view.height, corners[2] / view.width, 1 - y / view.height],
    [xs[0] / view.width, ys[0] / view.height, xs[1] / view.width, ys[1] / view.height],
  ];
}
console.log(JSON.stringify(out));
