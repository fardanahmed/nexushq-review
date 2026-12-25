import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { withExpected } from '../src/lib/review.ts';
import { CannotRead, read, type Field, type Reading } from '../src/lib/readers/index.ts';

const sample = (name: string) => readFileSync(new URL(`samples/${name}`, import.meta.url), 'utf8');
const json = (value: unknown) => read(JSON.stringify(value));
const find = ({ fields }: Reading, name: string): Field => {
  const field = fields.find((f) => f.name === name);
  assert.ok(field, `${name} is missing. There are: ${fields.map((f) => f.name).join(', ')}`);
  return field;
};
const near = (actual: number | null, expected: number) =>
  assert.ok(actual !== null && Math.abs(actual - expected) < 0.0006, `${actual}, not ${expected}`);
const at = (field: Field, ...expected: number[]) => {
  assert.ok(field.box, `${field.name} has no box`);
  [field.box.x, field.box.y, field.box.w, field.box.h].forEach((n, i) => near(n, expected[i]!));
};
const says = (source: unknown, message: RegExp) =>
  assert.throws(
    () => (typeof source === 'string' ? read(source) : json(source)),
    (error: Error) => {
      assert.ok(error instanceof CannotRead, `${error.name}: ${error.message}`);
      assert.match(error.message, message);
      return true;
    },
  );

test('Textract: the sample form of Amazon', () => {
  const result = read(sample('textract-intake.json'));
  assert.equal(result.reader, 'Amazon Textract');
  assert.equal(result.fields.length, 31);
  assert.deepEqual(result.pages, [{ width: null, height: null }]); // Textract never gives the size of the page.
  const sex = find(result, 'Sex');
  assert.equal(sex.value, 'M');
  // Empty on the form: the field is there, with the number Textract gives for it.
  const email = find(result, 'Email Address');
  assert.equal(email.value, '');
  near(email.confidence, 0.86);
  // Down the page: the patient first, the two contacts after that.
  assert.deepEqual(
    result.fields.filter((f) => f.name === 'First Name').map((f) => f.value),
    ['ALEJANDRO', 'CARLOS', 'JANE'],
  );
  // The first question of the form is answered with yes.
  assert.deepEqual([find(result, 'Yes').value, find(result, 'No').value], ['Selected', 'Not selected']);
});

test('Textract: a value is as sure as its worst word, and a field over two answers is put together', () => {
  const block = (Id: string, more: object) => ({
    Id,
    Geometry: { BoundingBox: { Left: 0.1, Top: 0.2, Width: 0.3, Height: 0.04 } },
    ...more,
  });
  const key = block('k', {
    BlockType: 'KEY_VALUE_SET',
    EntityTypes: ['KEY'],
    Confidence: 99,
    Page: 2,
    Relationships: [
      { Type: 'VALUE', Ids: ['v'] },
      { Type: 'CHILD', Ids: ['n'] },
    ],
  });
  const rest = [
    block('v', {
      BlockType: 'KEY_VALUE_SET',
      EntityTypes: ['VALUE'],
      Confidence: 98,
      Relationships: [{ Type: 'CHILD', Ids: ['w1', 'w2', 'gone'] }],
    }),
    block('n', { BlockType: 'WORD', Text: 'Total:', Confidence: 12 }),
    block('w1', { BlockType: 'WORD', Text: '12', Confidence: 97 }),
    block('w2', { BlockType: 'WORD', Text: 'EUR', Confidence: 41 }),
  ];
  const result = json([{ Blocks: [key] }, { Blocks: rest }]);
  assert.equal(result.fields.length, 1);
  assert.deepEqual(
    { ...result.fields[0], box: null },
    { id: 'f1', name: 'Total', value: '12 EUR', confidence: 0.41, page: 2, box: null },
  );
  at(result.fields[0]!, 0.1, 0.2, 0.3, 0.04);
  assert.equal(result.pages.length, 2);
  // Nothing found beside the question: the place of the question itself.
  at(json({ Blocks: [key] }).fields[0]!, 0.1, 0.2, 0.3, 0.04);
  delete (rest[2] as { Confidence?: number }).Confidence;
  assert.equal(json({ Blocks: [key, ...rest] }).fields[0]!.confidence, null);
});

test('Azure: the invoice from the specification, version 4', () => {
  const result = read(sample('azure-invoice.json'));
  assert.equal(result.reader, 'Azure Document Intelligence');
  assert.deepEqual(result.pages, [{ width: 8.5, height: 11 }]);
  assert.equal(result.fields.length, 50);
  const due = find(result, 'AmountDue');
  assert.deepEqual([due.value, due.confidence, due.page], ['$610.00', 0.973, 1]);
  // 7.3842 of 8.5 inches from the left, 8.0584 of 11 from the top.
  at(due, 0.8687, 0.7326, 0.0628, 0.0131);
  assert.equal(find(result, 'Items 2, Description').value, 'Document Fee');
  // Not printed on the page: a value, and no place.
  assert.deepEqual([find(result, 'Locale').value, find(result, 'Locale').box], ['en-US', null]);
});

test('Azure: key-value pairs, the points of the SDK, and marks', () => {
  const pages = [{ pageNumber: 1, width: 1000, height: 2000, unit: 'pixel' }];
  const region = (...polygon: unknown[]) => [{ pageNumber: 1, polygon }];
  const pair = json({
    status: 'succeeded',
    analyzeResult: {
      pages,
      keyValuePairs: [
        {
          key: { content: 'Name:', boundingRegions: region(100, 200, 300, 200, 300, 240, 100, 240) },
          value: { content: 'Ada\nLovelace', boundingRegions: region(400, 200, 600, 200, 600, 240, 400, 240) },
          confidence: 0.61,
        },
        { key: { content: 'Phone', boundingRegions: region(100, 400, 300, 400, 300, 440, 100, 440) }, confidence: 0.5 },
      ],
    },
  });
  assert.deepEqual(
    pair.fields.map((f) => [f.name, f.value, f.confidence]),
    [
      ['Name', 'Ada Lovelace', 0.61],
      ['Phone', '', 0.5],
    ],
  );
  at(pair.fields[0]!, 0.4, 0.1, 0.2, 0.02);
  at(pair.fields[1]!, 0.1, 0.2, 0.2, 0.02); // Nothing written there: the place of the question.
  const sdk = json({
    modelId: 'own',
    pages,
    documents: [
      {
        fields: {
          Agreed: {
            kind: 'selectionMark',
            valueSelectionMark: 'selected',
            content: ':selected:',
            confidence: 0.9,
            boundingRegions: region({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }),
          },
          Rows: { kind: 'array', values: [{ kind: 'object', properties: { Price: { content: '3', confidence: 0 } } }] },
          Missing: null,
        },
      },
    ],
  });
  assert.deepEqual(
    sdk.fields.map((f) => [f.name, f.value, f.confidence]),
    [
      ['Agreed', 'selected', 0.9],
      ['Rows 1, Price', '3', 0],
      ['Missing', '', null],
    ],
  );
  at(sdk.fields[0]!, 0, 0, 0.1, 0.05);
  // Older answers say boundingBox, and each page has a size of its own.
  const second = json({
    analyzeResult: {
      pages: [...pages, { pageNumber: 2, width: 500, height: 1000 }],
      documents: [
        {
          fields: {
            Total: {
              content: '9',
              boundingRegions: [{ pageNumber: 2, boundingBox: [50, 100, 100, 100, 100, 200, 50, 200] }],
            },
          },
        },
      ],
    },
  });
  assert.equal(second.fields[0]!.page, 2);
  at(second.fields[0]!, 0.1, 0.1, 0.1, 0.1);
});

test('Google: the outer value says 100 %, the part that was read says 1 %', () => {
  const result = read(sample('google-invoice.json'));
  assert.equal(result.reader, 'Google Document AI');
  assert.equal(result.fields.length, 31);
  assert.ok(!result.fields.some((f) => f.name === 'vat'));
  near(find(result, 'vat, tax_amount').confidence, 0.0085);
  assert.equal(find(result, 'line_item 3, description').value, 'Resource C');
  assert.equal(find(result, 'receiver_address').value, '222 Main Street Anytown, USA');
});

test('Google: the form parser', () => {
  const result = read(sample('google-form.json'));
  assert.equal(result.fields.length, 17);
  assert.deepEqual(result.pages, [{ width: 1845, height: 2167 }]);
  const phone = find(result, 'Phone #');
  assert.equal(phone.value, '(906) 917-3486');
  at(phone, 0.6558, 0.2515, 0.226, 0.036);
});

test('Google: zeros are left out, places count whole characters, boxes come in pixels too', () => {
  const result = json({
    // The sign at the start is one character for Google and two for JavaScript.
    text: '𠮷 No: 42',
    pages: [{ dimension: { width: 200, height: 100 } }, { dimension: { width: 200, height: 100 }, formFields: [] }],
    entities: [
      {
        type: 'number',
        confidence: 0.7,
        textAnchor: { textSegments: [{ startIndex: { low: 6, high: 0 }, endIndex: '8' }] },
        pageAnchor: {
          pageRefs: [{ boundingPoly: { normalizedVertices: [{}, { x: 0.5 }, { x: 0.5, y: 0.25 }, { y: 0.25 }] } }],
        },
      },
      {
        type: 'total',
        mentionText: '9',
        pageAnchor: {
          pageRefs: [
            {
              page: '1',
              boundingPoly: {
                vertices: [
                  { x: 20, y: 10 },
                  { x: 40, y: 20 },
                ],
              },
            },
          ],
        },
      },
    ],
  });
  assert.deepEqual(
    result.fields.map((f) => [f.name, f.value, f.confidence, f.page]),
    [
      ['number', '42', 0.7, 1],
      ['total', '9', null, 2],
    ],
  );
  at(result.fields[0]!, 0, 0, 0.5, 0.25);
  at(result.fields[1]!, 0.1, 0.1, 0.1, 0.1);
  const box = json({
    pages: [
      {
        formFields: [
          {
            fieldName: { textAnchor: { content: 'Agree:' } },
            fieldValue: { confidence: 0.8 },
            valueType: 'unfilled_checkbox',
          },
        ],
      },
    ],
  });
  assert.deepEqual([box.fields[0]!.name, box.fields[0]!.value], ['Agree', 'Not selected']);
  // Nothing written there: the place of the question. A value that is only worked out: its text.
  const corner = { normalizedVertices: [{}, { x: 0.5, y: 0.25 }] };
  const asked = { textAnchor: { content: 'Phone' }, boundingPoly: corner };
  at(json({ pages: [{ formFields: [{ fieldName: asked }] }] }).fields[0]!, 0, 0, 0.5, 0.25);
  assert.equal(
    json({ entities: [{ type: 'due', normalizedValue: { text: '2026-12-16' } }] }).fields[0]!.value,
    '2026-12-16',
  );
});

test('Tesseract: the words of the delivery note, with and without the size of the picture', () => {
  const source = sample('tesseract.json');
  const table = read(sample('tesseract.tsv'));
  const known = read(source, { width: 1800, height: 2320 });
  assert.equal(known.reader, 'Tesseract');
  const number = (r: Reading) => r.fields.find((f) => f.value === 'DN-20417')!;
  near(number(known).confidence, 0.87);
  // The table of the command line says the same about the same page.
  assert.deepEqual(table.pages, [{ width: 1800, height: 2320 }]);
  // Tesseract.js cuts the number to whole percents, the table has all of it.
  assert.equal(Math.floor(number(table).confidence! * 100), 87);
  at(number(table), ...Object.values(number(known).box!));
  assert.equal(table.fields.length, known.fields.length);
  // Places in pixels are worth nothing without the picture: shown as not given, not as a wrong place.
  assert.ok(read(source).fields.every((f) => f.box === null && f.confidence !== null));
  assert.equal(known.note, undefined);
  // A smaller copy: some words would still fit on it, in the wrong places. So none is shown, and it says why.
  const small = read(source, { width: 1100, height: 1418 });
  assert.ok(small.fields.every((f) => f.box === null));
  assert.match(small.note!, /the very picture that it read/);
  // Too narrow or too low is enough. So it is for the one list of words of older versions.
  for (const size of [
    { width: 1100, height: 2320 },
    { width: 1800, height: 1000 },
  ])
    assert.ok(read(source, size).note, `${size.width} x ${size.height}`);
  const old = { words: [{ text: 'old', confidence: 50, bbox: { x0: 10, y0: 10, x1: 90, y1: 20 } }] };
  assert.ok(read(JSON.stringify(old), { width: 50, height: 50 }).note);
  // Each page of the table has a size of its own.
  const two = [
    'level page_num block_num line_num word_num left top width height conf text',
    '1 1 0 0 0 0 0 100 100 -1 ',
    '1 2 0 0 0 0 0 200 400 -1 ',
    '5 2 1 1 1 20 40 20 40 90 there',
  ];
  at(read(two.join('\n').replaceAll(' ', '\t')).fields[0]!, 0.1, 0.1, 0.1, 0.1);
  assert.equal(
    json({ jobId: 'a', data: { words: [{ text: 'old', confidence: 50, bbox: {} }] } }).fields[0]!.name,
    'Word 1',
  );
});

test('plain JSON: our own shape, and the flat one that language models write', () => {
  const own = json({
    reader: 'My reader',
    pages: [{ width: 10, height: 20 }],
    fields: [
      { name: 'Total', value: 12.5, confidence: 0.93, page: 2, box: { x: 0.1, y: 0.2, w: 0.3, h: 0.1 } },
      { name: 'Date', value: null },
    ],
  });
  assert.equal(own.reader, 'My reader');
  assert.deepEqual(own.pages, [
    { width: 10, height: 20 },
    { width: null, height: null },
  ]);
  assert.deepEqual(
    own.fields.map((f) => [f.name, f.value, f.confidence, f.page]),
    [
      ['Date', '', null, 1],
      ['Total', '12.5', 0.93, 2],
    ],
  );
  assert.deepEqual(
    json({ total: '12', paid: true, note: null, rows: [1] }).fields.map((f) => [f.name, f.value, f.confidence, f.box]),
    [
      ['total', '12', null, null],
      ['paid', 'true', null, null],
      ['note', '', null, null],
      ['rows 1', '1', null, null],
    ],
  );
  says(
    { fields: [{ name: 'Total', value: '1', confidence: 93 }] },
    /confidence of "Total" has to be a number from 0 to 1/,
  );
  says({ fields: [{ name: 'Total', value: '1', confidence: '0.9' }] }, /from 0 to 1/);
  says({ fields: [{ name: 'Total', value: '1', box: { x: 100, y: 1, w: 5, h: 5 } }] }, /box of "Total"/);
  says({ fields: [{ value: '1' }] }, /Field 1 has no name/);
  says({ fields: [{ name: 'Rows', value: [] }] }, /value of "Rows" is a list/);
  says({ fields: [] }, /no fields/);
});

test('a box over the edge by a hair is cut, one without a size is none', () => {
  const box = (x: number, y: number, w: number, h: number) =>
    json({ fields: [{ name: 'Total :', value: '1', box: { x, y, w, h } }] }).fields[0]!;
  assert.deepEqual(box(-0.01, -0.01, 0.51, 0.51).box, { x: 0, y: 0, w: 0.5, h: 0.5 });
  assert.deepEqual(box(0.5, 0.5, 0.51, 0.51).box, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
  assert.equal(box(0, 0, 1, 1).name, 'Total');
  assert.throws(() => box(0.1, 0.1, 0, 0.1), CannotRead);
  assert.throws(() => box(0.1, 0.1, 0.1, 0), CannotRead);
});

test('what is not given stays not given, whatever comes instead', () => {
  for (const confidence of [undefined, null, '97', -1, 101, Number.NaN, {}]) {
    const Blocks = [
      { Id: 'k', BlockType: 'KEY_VALUE_SET', EntityTypes: ['KEY'], Relationships: [{ Type: 'VALUE', Ids: ['v'] }] },
      { Id: 'v', BlockType: 'KEY_VALUE_SET', Confidence: confidence },
    ];
    const { fields } = json({ Blocks });
    assert.deepEqual([fields[0]!.name, fields[0]!.confidence, fields[0]!.box], ['No name given', null, null]);
  }
});

test('a wrong file gets a plain sentence', () => {
  says('', /empty/);
  says('  \n', /empty/);
  says('Total: 12', /not JSON/);
  says('{"Blocks": [', /not JSON/);
  says('[]', /no fields/);
  says('12', /no fields/);
  says('null', /no fields/);
  says({}, /do not know this format/);
  says({ a: { b: 1 } }, /do not know this format/);
  says({ Blocks: [{ BlockType: 'LINE', Text: 'a' }] }, /AnalyzeDocument with the feature FORMS/);
  says({ ExpenseDocuments: [] }, /invoices or identity cards/);
  says({ IdentityDocuments: [] }, /invoices or identity cards/);
  says(sample('azure-old.json'), /old format of Azure/);
  says({ status: 'running' }, /not finished.*"running"/);
  says({ analyzeResult: { pages: [] } }, /from Azure, but it has no fields/);
  says({ document: { text: 'a', pages: [{}] } }, /Google Document AI, but it has no fields/);
  says({ text: 'a', blocks: null }, /found no words.*blocks: true/);
  says('level\tpage_num\tblock_num\n1\t1\t0', /found no words/);
  says('level\tpage_num\tconf\ttext\n5\t1\t95\t ', /found no words/);
});

test('a field that was not found is there, empty and without a number, in all five formats', () => {
  const azure = (fields: unknown) => json({ analyzeResult: { pages: [], documents: [{ fields }] } });
  const wanted = ['Total', '', null];
  const seen = (reading: Reading) => reading.fields.map((f) => [f.name, f.value, f.confidence]);
  const textract = json({
    Blocks: [
      { Id: 'k', BlockType: 'KEY_VALUE_SET', EntityTypes: ['KEY'], Relationships: [{ Type: 'CHILD', Ids: ['w'] }] },
      { Id: 'w', BlockType: 'WORD', Text: 'Total' },
    ],
  });
  assert.deepEqual(seen(textract), [wanted]);
  for (const nothing of [
    null,
    {},
    { type: 'string' },
    { type: 'array', valueArray: [] },
    { type: 'object', valueObject: {} },
  ]) {
    assert.deepEqual(seen(azure({ Total: nothing })), [wanted]);
  }
  assert.deepEqual(seen(json({ document: { entities: [{ type: 'Total' }] } })), [wanted]);
  const google = { pages: [{ formFields: [{ fieldName: { textAnchor: { content: 'Total' } } }] }] };
  assert.deepEqual(seen(json({ document: google })), [wanted]);
  assert.deepEqual(seen(json({ fields: [{ name: 'Total', value: null }] })), [wanted]);
  assert.deepEqual(seen(json({ Total: null })), [wanted]);
  // Tesseract knows words and no fields, so the names have to come from a person. That works for every format.
  for (const reading of [read(sample('tesseract.json')), read(sample('tesseract.tsv')), textract]) {
    const all = withExpected(reading, ['Discount']).fields;
    assert.equal(all.length, reading.fields.length + 1);
    assert.deepEqual([all.at(-1)!.name, all.at(-1)!.value, all.at(-1)!.confidence], ['Discount', '', null]);
  }
});

test('a file with the mark of UTF-8 at its start opens', () => {
  assert.equal(read('\uFEFF{"Total": "1"}').fields[0]!.value, '1');
});

test('flat JSON: groups and lists are taken apart, nothing is left out', () => {
  const nested = json({ Total: 12, Address: { City: 'York', Lines: ['8 Quay St', null] }, Items: [], Notes: {} });
  assert.deepEqual(
    nested.fields.map((f) => [f.name, f.value]),
    [
      ['Total', '12'],
      ['Address, City', 'York'],
      ['Address, Lines 1', '8 Quay St'],
      ['Address, Lines 2', ''],
      ['Items', ''],
      ['Notes', ''],
    ],
  );
});

test('a damaged page number does not make a billion pages', () => {
  const wild = read(JSON.stringify({ fields: [{ name: 'a', value: 'b', page: 1_000_000_000 }] }));
  assert.deepEqual([wild.pages.length, wild.fields[0]!.page], [1, 1]);
});

test('broken answers never crash a reader', () => {
  const samples = [
    'textract-intake.json',
    'azure-invoice.json',
    'google-invoice.json',
    'google-form.json',
    'tesseract.json',
  ];
  const junk = [null, 7, 'x', [], {}, [null], [[1]], { a: null }];
  let n = 1;
  const next = (max: number) => (n = (n * 48271) % 2147483647) % max;
  for (let round = 0; round < 1500; round++) {
    const root = JSON.parse(sample(samples[round % samples.length]!));
    // Walks to a place at random and puts something else there.
    for (let hits = 0; hits < 3; hits++) {
      let spot = root;
      for (let depth = next(9); depth > 0; depth--) {
        const inside = Object.values(spot).filter(
          (v): v is Record<string, unknown> => !!v && typeof v === 'object' && Object.keys(v).length > 0,
        );
        if (!inside.length) break;
        spot = inside[next(inside.length)];
      }
      const keys = Object.keys(spot);
      if (keys.length) spot[keys[next(keys.length)]!] = structuredClone(junk[next(junk.length)]);
    }
    try {
      for (const f of json(root).fields) {
        assert.equal(typeof f.name + typeof f.value, 'stringstring');
        assert.ok(f.confidence === null || (f.confidence >= 0 && f.confidence <= 1));
        assert.ok(!f.box || Object.values(f.box).every((v) => v >= 0 && v <= 1));
      }
    } catch (error) {
      if (!(error instanceof CannotRead)) throw error;
    }
  }
});
