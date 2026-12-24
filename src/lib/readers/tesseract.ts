import {
  boxAround,
  CannotRead,
  list,
  reading,
  share,
  words,
  type Field,
  type Json,
  type Reading,
  type Size,
} from './shape.ts';

const nothing = 'Tesseract found no words here.';

/**
 * Tesseract.js, `(await worker.recognize(picture, {}, { blocks: true })).data`. It reads words, it knows no fields.
 * Places are in pixels and the size of the picture is not in there, so it has to come from the picture itself.
 * https://github.com/naptha/tesseract.js/blob/master/docs/api.md
 */
export function readTesseract(json: Json, picture?: Size): Reading {
  const data = json.data ?? json;
  const lines = list(data.blocks)
    .flatMap((block) => list(block.paragraphs))
    .flatMap((paragraph) => list(paragraph.lines))
    .map((line) => list(line.words));
  const all = lines.length ? lines.flat() : list(data.words);
  // A smaller copy of the page: some words would still land on it, in the wrong places.
  const fits = !picture || !all.some(({ bbox }) => bbox?.x1 > picture.width! || bbox?.y1 > picture.height!);
  const size = (fits && picture) || { width: null, height: null };
  // Version 5 and older had all words in one list as well.
  const rows = (lines.length ? lines : [list(data.words)]).flatMap((line, l) =>
    line.map((word, w) => ({
      name: lines.length ? `Line ${l + 1}, word ${w + 1}` : `Word ${w + 1}`,
      value: words(word.text),
      confidence: share(word.confidence, 100),
      page: 1,
      box: word.bbox
        ? boxAround(
            [
              { x: word.bbox.x0, y: word.bbox.y0 },
              { x: word.bbox.x1, y: word.bbox.y1 },
            ],
            size,
          )
        : null,
    })),
  );
  if (!rows.length) {
    throw new CannotRead(
      `${nothing} With tesseract.js 6 and newer, ask for the words: recognize(picture, {}, { blocks: true }).`,
    );
  }
  return {
    ...reading('Tesseract', picture ? [picture] : [], rows),
    note: fits
      ? undefined
      : 'The places do not fit on this picture. Tesseract.js counts in pixels, so add the very picture that it read, in the same size.',
  };
}

/**
 * The table of the command line, `tesseract page.png out tsv`. Level 1 is a page, level 5 a word.
 * https://tesseract-ocr.github.io/tessdoc/Command-Line-Usage.html
 */
export function readTesseractTable(table: string): Reading {
  const [head, ...body] = table.split(/\r?\n/).map((line) => line.split('\t'));
  const pages: Size[] = [];
  const rows: Omit<Field, 'id'>[] = [];
  for (const cells of body) {
    const at = (name: string) => Number(cells[head!.indexOf(name)]);
    const page = at('page_num');
    if (at('level') === 1) pages[page - 1] = { width: at('width') || null, height: at('height') || null };
    const value = words(cells[head!.indexOf('text')]);
    if (at('level') !== 5 || !value) continue;
    const [x, y] = [at('left'), at('top')];
    rows.push({
      name: `Block ${at('block_num')}, line ${at('line_num')}, word ${at('word_num')}`,
      value,
      confidence: share(at('conf'), 100),
      page,
      box: boxAround(
        [
          { x, y },
          { x: x + at('width'), y: y + at('height') },
        ],
        pages[page - 1] ?? { width: null, height: null },
      ),
    });
  }
  if (!rows.length) throw new CannotRead(nothing);
  return reading('Tesseract', pages, rows);
}
