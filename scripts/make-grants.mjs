// Makes the six sample forms, small grant applications. Everything in them is made up: node scripts/make-grants.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { PDFDocument, PDFHexString, PDFName, StandardFonts, rgb } from 'pdf-lib';

const names = ['Applicant', 'Start date', 'People reached', 'Amount asked'];
const forms = [
  // 24/03 in the second one says how all of them write a date.
  ['Riverside Choir', '03/04/2027', '120', '2,400.00'],
  ['Hill Street Garden', '24/03/2027', '85', '950.00'],
  // The field was changed after the page was drawn.
  ['Harbour Reading Club', '01/05/2027', '40', '1,050.00', { 'Amount asked': '1,500.00' }],
  ['Northfield Chess Club', '12/04/2027', '', '800.00'],
  ['Old Mill Theatre', '05/06/2027', '300', '1.234'],
  ['Bridge Street Kitchen', 'after Easter', '65', '3,150.00'],
];
const folder = 'tests/samples/grants';
mkdirSync(folder, { recursive: true });

for (const [i, [...values]] of forms.entries()) {
  const behind = typeof values.at(-1) === 'object' ? values.pop() : {};
  const pdf = await PDFDocument.create();
  // The same file every time.
  for (const set of ['setCreationDate', 'setModificationDate']) pdf[set](new Date('2026-12-25T00:00:00Z'));
  pdf.setTitle('Small grant application (made up)');
  const [font, bold] = [await pdf.embedFont(StandardFonts.Helvetica), await pdf.embedFont(StandardFonts.HelveticaBold)];
  const page = pdf.addPage([420, 420]);
  const form = pdf.getForm();
  page.drawText('Small grant application', { x: 40, y: 360, size: 20, font: bold });
  page.drawText('A made-up example', { x: 40, y: 340, size: 10, font });
  names.forEach((name, n) => {
    const y = 270 - n * 65;
    page.drawText(name, { x: 40, y: y + 36, size: 11, font: bold });
    const field = form.createTextField(name);
    field.setText(values[n] || undefined);
    field.addToPage(page, {
      x: 40,
      y,
      width: 340,
      height: 28,
      borderWidth: 1,
      borderColor: rgb(0.45, 0.5, 0.56),
      font,
    });
    field.setFontSize(13);
  });
  form.updateFieldAppearances(font);
  for (const [name, value] of Object.entries(behind))
    form.getTextField(name).acroField.dict.set(PDFName.of('V'), PDFHexString.fromText(value));
  const file = `${folder}/grant-${i + 1}.pdf`;
  writeFileSync(file, await pdf.save({ updateFieldAppearances: false }));
  console.log(file);
}
