import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PDFDocument, PDFName, PDFRadioGroup, StandardFonts } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readForms } from '../src/lib/forms.ts';
import { tableCsv, toRows, toTables } from '../src/lib/table.ts';
import { xlsx } from '../src/lib/xlsx.ts';
import { makeForm } from './make-form.ts';

const open = async (data: ArrayBuffer) => getDocument({ data, verbosity: 0, useWasm: false });
type Files = Record<string, Uint8Array<ArrayBuffer>>;
const read = (files: Files) =>
  readForms(
    Object.entries(files).map(([name, bytes]) => ({ name, arrayBuffer: async () => bytes.slice().buffer })),
    open as Parameters<typeof readForms>[1],
  );
const sample = (name: string) => new Uint8Array(readFileSync(new URL(`samples/${name}`, import.meta.url)));

/** A stack of one kind of form, with one field for each column. */
async function stack(
  columns: Record<string, string[]>,
  options: (row: number) => Parameters<typeof makeForm>[1] = () => ({}),
) {
  const files: Files = {};
  for (let i = 0; i < Object.values(columns)[0]!.length; i++) {
    const values = Object.fromEntries(Object.entries(columns).map(([name, all]) => [name, all[i]!]));
    files[`${i + 1}.pdf`] = await makeForm(values, options(i));
  }
  const { forms, problems } = await read(files);
  assert.deepEqual(problems, []);
  return forms;
}
const only = (forms: Parameters<typeof toTables>[0]) => {
  const { tables, note } = toTables(forms);
  assert.equal(tables.length, 1);
  assert.equal(note, null);
  return tables[0]!;
};
const column = (forms: Parameters<typeof toTables>[0], c = 0) => only(forms).rows.map(({ cells }) => cells[c]!.value);
const questions = (forms: Parameters<typeof toTables>[0]) => only(forms).doubts.map(({ says }) => says);

// What the page promises, sentence by sentence.

test('03/04/2026: 3 April or 4 March? Another form in the stack says 24/03, so it knows and does not ask', async () => {
  const alone = await stack({ date: ['03/04/2026'] });
  assert.deepEqual(questions(alone), ['03/04/2026 can be 3 April 2026 or 4 March 2026.']);
  assert.deepEqual(
    only(alone).doubts[0]!.choices.map(({ value }) => value),
    ['2026-04-03', '2026-03-04'],
  );
  const british = await stack({ date: ['03/04/2026', '24/03/2026'] });
  assert.deepEqual(questions(british), []);
  assert.deepEqual(column(british), ['2026-04-03', '2026-03-24']);
  const american = await stack({ date: ['03/04/2026', '03/24/2026'] });
  assert.deepEqual(questions(american), []);
  assert.deepEqual(column(american), ['2026-03-04', '2026-03-24']);
  // One wrote it this way and one the other way: that settles nothing.
  const mixed = await stack({ date: ['03/04/2026', '03/24/2026', '24/03/2026'] });
  assert.deepEqual(questions(mixed), ['03/04/2026 can be 3 April 2026 or 4 March 2026.']);
});

test('1.234: one thousand or one and a bit? It looks at the rest of the column first', async () => {
  const alone = await stack({ total: ['1.234'] });
  assert.deepEqual(questions(alone), [
    '1.234 can be 1.234 (the point is for decimals) or 1234 (the point is for thousands).',
  ]);
  assert.deepEqual(column(await stack({ total: ['1.234', '422,96'] })), ['1234', '422.96']);
  assert.deepEqual(column(await stack({ total: ['1.234', '1.050,00', '70'] })), ['1234', '1050.00', '70']);
  // The others say that the point is for decimals. But none has three of them, so 1.234 is more likely a slip.
  assert.equal(questions(await stack({ total: ['1.234', '1,050.00', '2,400.00'] })).length, 1);
  assert.deepEqual(column(await stack({ litre: ['1.749', '0.999'] })), ['1.749', '0.999']);
  assert.deepEqual(column(await stack({ total: ['1,234', '$1,050.00', '1,23,456.78'] })), [
    '1234',
    '$1050.00',
    '123456.78',
  ]);
  assert.equal(questions(await stack({ total: ['1.234', '1,234', '7'] })).length, 2);
  // Nobody writes a zero before the thousands.
  assert.deepEqual(column(await stack({ total: ['0.500', '0,75'] })), ['0.500', '0.75']);
});

test('the field says 1,500.00, the page shows 1,050.00: you see the two and pick one', async () => {
  const forms = await stack({ total: ['1,050.00', '20.00'] }, (i) => (i ? {} : { behind: { total: '1,500.00' } }));
  const [doubt] = only(forms).doubts;
  assert.equal(doubt!.says, 'The field says 1,500.00, the page shows 1,050.00.');
  assert.equal(doubt!.form.file, '1.pdf');
  assert.deepEqual(
    doubt!.choices.map(({ says }) => says),
    ['1,500.00', '1,050.00'],
  );
  doubt!.field.answer = doubt!.choices[1];
  assert.deepEqual(questions(forms), []);
  assert.deepEqual(column(forms), ['1050.00', '20.00']);
});

test('nothing filled in: you see where, and in which file', async () => {
  const table = only(await stack({ name: ['Ana', 'Ben', 'Cy'], vat: ['', '', ''], phone: ['1', '', '3'] }));
  assert.deepEqual(
    table.gaps.map(({ column, at }) => [column, at.map(({ form }) => form.file)]),
    [
      ['phone', ['2.pdf']],
      ['vat', ['1.pdf', '2.pdf', '3.pdf']],
    ],
  );
  const { page, box } = table.gaps[0]!.at[0]!.field;
  assert.equal(page, 1);
  assert.ok(box && Math.abs(box.y - (842 - 720 - 20) / 842) < 0.01, JSON.stringify(box));
  assert.deepEqual(table.doubts, []);
});

test('everything else goes straight into the table, one row for each form', async () => {
  const values = {
    'customer.name': 'Zoë Tomás',
    'customer.address.street': '12 Mill Lane',
    number: '00417',
    card: '4111111111111111',
  };
  const more = {
    ...values,
    notes: 'Leave it.\nRing twice.',
    insured: true,
    news: false,
    land: { list: ['Poland', 'Portugal'], pick: 'Portugal' },
  };
  const { forms } = await read({ 'a.pdf': await makeForm(more), 'b.pdf': await makeForm(more) });
  const table = only(forms);
  assert.deepEqual(table.columns, [
    'customer.name',
    'customer.address.street',
    'number',
    'card',
    'notes',
    'insured',
    'news',
    'land',
  ]);
  assert.deepEqual([table.doubts, table.gaps], [[], []]);
  assert.deepEqual(
    table.rows.map(({ file, cells }) => [file, ...cells.map(({ value }) => value)]),
    ['a.pdf', 'b.pdf'].map((file) => [
      file,
      'Zoë Tomás',
      '12 Mill Lane',
      '00417',
      '4111111111111111',
      'Leave it.\nRing twice.',
      'Yes',
      'No',
      'Portugal',
    ]),
  );
});

test('scans, photos, printed PDFs, a password, a broken file: each says what it is, and none stops the others', async () => {
  const printed = await PDFDocument.create();
  printed.addPage().drawText('Name: Ana', { font: await printed.embedFont(StandardFonts.Helvetica) });
  const scan = await PDFDocument.create();
  scan.addPage().drawRectangle({ width: 50, height: 50 });
  const cycle = await PDFDocument.create();
  cycle.addPage();
  cycle.getForm().acroForm.dict.set(PDFName.of('XFA'), cycle.context.obj(['template', 'form']));
  const good = await makeForm({ name: 'Ana' });
  const files: Files = {
    'cycle.pdf': new Uint8Array(await cycle.save()),
    'printed.pdf': new Uint8Array(await printed.save()),
    'scan.pdf': new Uint8Array(await scan.save()),
    'photo.jpg': new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]),
    'empty.pdf': new Uint8Array(),
    'half.pdf': good.slice(0, 700),
    'locked.pdf': sample('locked.pdf'),
    'good.pdf': good,
  };
  const { forms, problems } = await read(files);
  assert.deepEqual(
    forms.map(({ file }) => file),
    ['good.pdf'],
  );
  assert.deepEqual(Object.fromEntries(problems.map(({ file, says }) => [file, says])), {
    'cycle.pdf':
      'This form was made with Adobe LiveCycle, in a format that is not read here. Open it in Adobe Acrobat.',
    'printed.pdf': 'This file has no form fields: the answers are printed into the page.',
    'scan.pdf': 'This file is a scan or a photo. It has no form fields.',
    'photo.jpg': 'This file is damaged, or it is not a PDF.',
    'empty.pdf': 'This file is damaged, or it is not a PDF.',
    'half.pdf': 'This file is damaged, or it is not a PDF.',
    'locked.pdf': 'This file has a password. Save a copy without it, and add the copy.',
  });
});

test('one broken, one locked and one scanned file: all the others are in the table', async () => {
  const scan = await PDFDocument.create();
  scan.addPage().drawRectangle({ width: 50, height: 50 });
  const good = async (name: string) => makeForm({ name });
  const { forms, problems } = await read({
    'broken.pdf': (await good('x')).slice(0, 700),
    '1.pdf': await good('Ana'),
    'locked.pdf': sample('locked.pdf'),
    '2.pdf': await good('Ben'),
    '3.pdf': await good('Cy'),
    'scan.pdf': new Uint8Array(await scan.save()),
    '4.pdf': await good('Dora'),
  });
  assert.deepEqual(
    problems.map(({ file }) => file),
    ['broken.pdf', 'locked.pdf', 'scan.pdf'],
  );
  assert.equal(new Set(problems.map(({ says }) => says)).size, 3);
  assert.deepEqual(
    only(forms).rows.map(({ file, cells }) => [file, cells[0]!.value]),
    [
      ['1.pdf', 'Ana'],
      ['2.pdf', 'Ben'],
      ['3.pdf', 'Cy'],
      ['4.pdf', 'Dora'],
    ],
  );
});

test('the columns follow the form from top to bottom and page by page, not the order inside the file', async () => {
  const pdf = await PDFDocument.create();
  const pages = [pdf.addPage([595, 842]), pdf.addPage([595, 842])];
  const at: Record<string, [page: number, x: number, y: number]> = {
    'signed by': [1, 50, 300],
    town: [0, 300, 701],
    'a remark': [0, 50, 100],
    amount: [1, 50, 700],
    applicant: [0, 50, 780],
    street: [0, 50, 700],
  };
  for (const [name, [page, x, y]] of Object.entries(at)) {
    const field = pdf.getForm().createTextField(name);
    field.setText('x');
    field.addToPage(pages[page]!, { x, y, width: 200, height: 20 });
  }
  const { forms } = await read({ 'a.pdf': new Uint8Array(await pdf.save()) });
  const order = ['applicant', 'street', 'town', 'a remark', 'amount', 'signed by'];
  assert.deepEqual(only(forms).columns, order);
  assert.equal(tableCsv(only(forms)).split('\r\n')[0], `\uFEFFFile,${order.join(',')}`);
});

test('a file that the disk does not give back does not stop the others', async () => {
  const good = await makeForm({ name: 'Ana' });
  const gone = { name: 'gone.pdf', arrayBuffer: () => Promise.reject(new DOMException('', 'NotReadableError')) };
  const { forms, problems } = await readForms(
    [gone, { name: 'good.pdf', arrayBuffer: async () => good.slice().buffer }],
    open as Parameters<typeof readForms>[1],
  );
  assert.deepEqual([forms.length, problems], [1, [{ file: 'gone.pdf', says: 'This file could not be read.' }]]);
});

test('a wrong name that looks like a name gets through', async () => {
  assert.deepEqual(questions(await stack({ name: ['Ana Silva', 'Ana Slva'] })), []);
});

test('the six sample forms: three questions and one gap', async () => {
  const names = [1, 2, 3, 4, 5, 6].map((n) => `grant-${n}.pdf`);
  const { forms } = await read(Object.fromEntries(names.map((name) => [name, sample(`grants/${name}`)])));
  const table = only(forms);
  assert.deepEqual(table.columns, ['Applicant', 'Start date', 'People reached', 'Amount asked']);
  assert.deepEqual(
    table.rows.map(({ cells }) => cells.map(({ value, is }) => (is === 'open' ? '?' : value))),
    [
      ['Riverside Choir', '2027-04-03', '120', '2400.00'],
      ['Hill Street Garden', '2027-03-24', '85', '950.00'],
      ['Harbour Reading Club', '2027-05-01', '40', '?'],
      ['Northfield Chess Club', '2027-04-12', '', '800.00'],
      ['Old Mill Theatre', '2027-06-05', '300', '?'],
      ['Bridge Street Kitchen', '?', '65', '3150.00'],
    ],
  );
  assert.deepEqual(
    table.doubts.map(({ form, says }) => [form.file, says]),
    [
      ['grant-6.pdf', "This can't be read as a date: after Easter"],
      ['grant-3.pdf', 'The field says 1,500.00, the page shows 1,050.00.'],
      ['grant-5.pdf', '1.234 can be 1.234 (the point is for decimals) or 1234 (the point is for thousands).'],
    ],
  );
  assert.deepEqual(
    table.gaps.map(({ column, at }) => [column, at.map(({ form }) => form.file)]),
    [['People reached', ['grant-4.pdf']]],
  );
});

// What a person answers.

test('one answer settles the column', async () => {
  const forms = await stack({ date: ['03/04/2026', '05/06/2026', '07/08/2026'] });
  assert.equal(questions(forms).length, 3);
  const [first] = only(forms).doubts;
  first!.field.answer = first!.choices[1];
  assert.deepEqual(questions(forms), []);
  assert.deepEqual(column(forms), ['2026-03-04', '2026-05-06', '2026-07-08']);
});

test('what the page shows can have two meanings itself, then there is a second question', async () => {
  const forms = await stack({ date: ['03/04/2026'] }, () => ({ behind: { date: '05/04/2026' } }));
  const [first] = only(forms).doubts;
  first!.field.answer = first!.choices[1];
  assert.deepEqual(questions(forms), ['03/04/2026 can be 3 April 2026 or 4 March 2026.']);
  const [second] = only(forms).doubts;
  second!.field.answer = second!.choices[0];
  assert.deepEqual([questions(forms), column(forms)], [[], ['2026-04-03']]);
});

test('a person can type the answer, or say that nothing belongs there', async () => {
  const forms = await stack({ date: ['24/03/2026', 'tomorrow', '30/02/2026'], name: ['Ana', '', ''] });
  assert.deepEqual(questions(forms), []);
  const dates = await stack({ date: ['24/03/2026', '25/03/2026', 'tomorrow', '30/02/2026'] });
  assert.deepEqual(questions(dates), [
    "This can't be read as a date: tomorrow",
    "This can't be read as a date: 30/02/2026",
  ]);
  const [one, two] = only(dates).doubts;
  one!.field.answer = { value: '28/03/2026' };
  two!.field.answer = two!.choices[0];
  assert.deepEqual([questions(dates), column(dates)], [[], ['2026-03-24', '2026-03-25', '2026-03-28', '30/02/2026']]);
  const [gap] = only(forms).gaps;
  gap!.at[0]!.field.answer = { value: '', is: 'text' };
  assert.equal(only(forms).gaps[0]!.at.length, 1);
});

// Forms as other programs make them.

test('a field with a format looks different on the page and is still the same', async () => {
  const format = {
    total: 'AFNumber_Format(2, 0, 0, 0, "$", true);',
    euro: 'AFNumber_Format(2, 2, 0, 0, "", true);',
    day: 'AFDate_FormatEx("dd-mmm-yyyy");',
    share: 'AFPercent_Format(0, 0);',
    phone: 'AFSpecial_Format(2);',
  };
  const shown = { total: '$1,050.00', euro: '1.234,00', day: '03-Apr-2026', share: '50%', phone: '(555) 123-4567' };
  const behind = { total: '1050', euro: '1234', day: '3/4/2026', share: '0.5', phone: '5551234567' };
  const { forms } = await read({ 'a.pdf': await makeForm(shown, { behind, format }) });
  assert.deepEqual(questions(forms), []);
  assert.deepEqual(
    only(forms).rows[0]!.cells.map(({ value }) => value),
    ['1050', '1234', '2026-04-03', '0.5', '5551234567'],
  );
  const wrong = { total: '1500', euro: '1.234', day: '4/3/2026', share: '0.6', phone: '5551234568' };
  const { forms: other } = await read({ 'a.pdf': await makeForm(shown, { behind: wrong, format }) });
  assert.deepEqual(
    only(other).doubts.map(({ column }) => column),
    ['total', 'day', 'share', 'phone'],
  );
  assert.equal(only(other).rows[0]!.cells[1]!.value, '1234');
});

test('a file that asks to be drawn again says nothing about the page, an empty place in another one does', async () => {
  const behind = { name: 'Ben' };
  const redraw = await read({ 'a.pdf': await makeForm({ name: 'Ana', city: 'Rome' }, { behind, redraw: true }) });
  assert.deepEqual(questions(redraw.forms), []);
  const blank = await read({ 'a.pdf': await makeForm({ name: '', city: 'Rome' }, { behind }) });
  assert.deepEqual(questions(blank.forms), ['The field says Ben, the page shows nothing.']);
});

test('a field on two places is one column, and both places have to show it', async () => {
  const twice = (pdf: PDFDocument) => pdf.getForm().getTextField('ref').addToPage(pdf.addPage(), { x: 50, y: 50 });
  const { forms } = await read({ 'a.pdf': await makeForm({ ref: 'R-2281' }, { change: twice }) });
  assert.deepEqual([only(forms).columns, column(forms), questions(forms)], [['ref'], ['R-2281'], []]);
  assert.equal(forms[0]!.fields[0]!.shown.length, 2);
});

test('several boxes with one name are one answer', async () => {
  const boxes = (ticked: string | null) => (pdf: PDFDocument) => {
    const group = pdf.getForm().createRadioGroup('size') as PDFRadioGroup;
    for (const name of ['Small', 'Large']) group.addOptionToPage(name, pdf.getPage(0), { x: name.length * 9, y: 50 });
    if (ticked) group.select(ticked);
    return group;
  };
  const files: Files = {};
  for (const ticked of ['Small', 'Large', null])
    files[`${ticked}.pdf`] = await makeForm({ name: 'Ana' }, { change: (pdf) => void boxes(ticked)(pdf) });
  assert.deepEqual(column((await read(files)).forms, 1), ['Small', 'Large', '']);
  // The same with tick boxes: without the flag that makes them round, each box knows only about itself.
  for (const ticked of ['Small', 'Large', null])
    files[`${ticked}.pdf`] = await makeForm(
      { name: 'Ana' },
      { change: (pdf) => void boxes(ticked)(pdf).acroField.dict.set(PDFName.of('Ff'), pdf.context.obj(0)) },
    );
  const { forms } = await read(files);
  assert.deepEqual(column(forms, 1), ['Small', 'Large', '']);
  assert.deepEqual(
    only(forms).gaps.map(({ at }) => at[0]!.form.file),
    ['null.pdf'],
  );
});

test('a field that nobody can see', async () => {
  const hide = (row: number, ...rows: number[]) => (rows.includes(row) ? { hidden: ['partner'] } : {});
  const some = await stack({ partner: ['Ana', 'Ben', ''] }, (i) => hide(i, 1, 2));
  assert.deepEqual(questions(some), ["The field says Ben, the page doesn't show it."]);
  assert.deepEqual(only(some).gaps, []);
  assert.deepEqual(questions(await stack({ partner: ['v2', 'v2'] }, (i) => hide(i, 0, 1))), []);
});

test('two kinds of forms get two tables, and it says so', async () => {
  const { forms } = await read({
    'a.pdf': await makeForm({ name: 'Ana', city: 'Rome' }),
    'b.pdf': await makeForm({ total: '5' }),
    'c.pdf': await makeForm({ city: 'Lima', name: 'Cy' }),
  });
  const { tables, note } = toTables(forms);
  assert.equal(note, 'These are 2 different forms, so there are 2 tables.');
  assert.deepEqual(
    tables.map((table) => toRows(table).map((row) => row.map(({ value }) => value))),
    [
      [
        ['File', 'name', 'city'],
        ['a.pdf', 'Ana', 'Rome'],
        ['c.pdf', 'Cy', 'Lima'],
      ],
      [
        ['File', 'total'],
        ['b.pdf', '5'],
      ],
    ],
  );
});

test('codes that only look like a date or an amount', async () => {
  for (const code of ['12-05-26', '00417', '300 123 456', '+92 300 1234567', '192.168.1.1', '4111111111111111'])
    assert.deepEqual(
      [questions(await stack({ code: [code] })), column(await stack({ code: [code] }))],
      [[], [code]],
      code,
    );
  assert.deepEqual(column(await stack({ code: ['417', '00418'] })), ['417', '00418']);
  // Codes have one length, amounts don't.
  assert.deepEqual(column(await stack({ code: ['123.456.789', '987.654.321'] })), ['123.456.789', '987.654.321']);
  assert.deepEqual(column(await stack({ total: ['1.234.567', '1.234'] })), ['1234567', '1234']);
  assert.deepEqual(column(await stack({ total: ['€1.234.567', '€7.654.321'] })), ['€1234567', '€7654321']);
});

test('the public form W-9', async () => {
  const { forms, problems } = await read({ 'fw9.pdf': sample('fw9.pdf') });
  assert.deepEqual(problems, []);
  const table = only(forms);
  assert.equal(table.columns.length, 23);
  assert.equal(table.gaps.length, 15);
  assert.deepEqual(table.doubts, []);
  assert.ok(
    table.columns[0]!.endsWith('f1_01[0]') && table.columns.at(-1)!.endsWith('f1_15[0]'),
    table.columns.join('\n'),
  );
});

// What comes out.

const wild = {
  file: '1.pdf',
  name: '=HYPERLINK("http://x.example")',
  at: '@SUM(1)',
  phone: '+92 300 1234567',
  code: '00417',
  card: '4111111111111111',
  total: '-$1,050.50',
  day: '24/03/2026',
  odd: 'a <b> & "c" _x0041_ \u{1F600}',
};
const { file: _, ...fields } = wild;

test('CSV: no formulas, and a cell that waits is empty and says why', async () => {
  const forms = await stack(Object.fromEntries(Object.entries({ ...fields, odd: 'x' }).map(([k, v]) => [k, [v]])));
  const [, row] = tableCsv(only(forms)).split('\r\n');
  assert.equal(
    row,
    `1.pdf,"'=HYPERLINK(""http://x.example"")",'@SUM(1),'+92 300 1234567,00417,4111111111111111,'-$1050.50,2026-03-24,x`,
  );
  const open = tableCsv(only(await stack({ date: ['03/04/2026'] })));
  assert.equal(open, '\uFEFFFile,date,To check\r\n1.pdf,,date: 03/04/2026 can be 3 April 2026 or 4 March 2026.\r\n');
});

test('xlsx: numbers and dates are real ones, codes and formulas are text', async () => {
  const forms = await stack({ ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, [v]])), odd: ['x'] });
  forms[0]!.fields.at(-1)!.value = forms[0]!.fields.at(-1)!.shown[0] = wild.odd;
  const file = Buffer.from(xlsx([{ name: 'Forms', rows: toRows(only(forms)) }])).toString();
  const text = (value: string) => `<is><t xml:space="preserve">${value}</t></is>`;
  for (const value of ['00417', '4111111111111111', '@SUM(1)', '=HYPERLINK(&#34;http://x.example&#34;)'])
    assert.ok(file.includes(text(value)), value);
  assert.ok(file.includes(text('a &#60;b&#62; &#38; &#34;c&#34; _x005F_x0041_ \u{1F600}')));
  assert.ok(file.includes('<v>-1050.50</v>') && file.includes('formatCode="&#34;$&#34;0.00"'));
  assert.ok(file.includes(`<v>${46105}</v>`) && file.includes('formatCode="yyyy-mm-dd"'), 'the date');
  assert.ok(!file.includes('<f>'));
  // An empty cell is a normal one, so that a sum typed into it works.
  assert.ok(file.includes('<xf/><xf numFmtId="164"'));
  const wide = Buffer.from(xlsx([{ name: 'Wide', rows: [Array(703).fill({ value: 'x', is: 'text' })] }])).toString();
  for (const place of ['Z1', 'AA1', 'AZ1', 'BA1', 'ZZ1', 'AAA1']) assert.ok(wide.includes(`<c r="${place}"`), place);
  assert.equal(wide.match(/<c r=/g)!.length, new Set(wide.match(/<c r="\w+/g)).size);
});
