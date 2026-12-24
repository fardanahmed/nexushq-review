import { openPdf } from './pdf.ts';
import { boxAround, byPlace, CannotRead, type Box } from './readers/shape.ts';

/** `open` waits for a person. `text` stays as it was written. */
export type Cell = { value: string; is: 'text' | 'date' | 'number' | 'open' };
/** One field of a filled form. */
export type FormField = {
  name: string;
  /** What the form calls it for people who can't see it. Often empty. */
  title: string;
  /** What is stored in the file. */
  value: string;
  /** What the page shows in that place, once for each place. Empty when the file doesn't say. */
  shown: string[];
  /** The field is there, and nobody can see it on the page. */
  hidden: boolean;
  /** A tick box always says something: "No" is an answer and not a gap. */
  tick: boolean;
  /** From the form itself: how it writes on the page what somebody typed. 1050 becomes $1,050.00. */
  format?: { is: 'date'; first: 'day' | 'month' } | { is: 'number'; sign: ',' | '.' } | { is: 'other' };
  page: number;
  box: Box | null;
  /** What a person said about this field. Without `is` it is read like any other value. */
  answer?: { value: string; is?: Cell['is'] };
};
export type Form = { file: string; fields: FormField[] };
/** A file that can't go into the table, and why, in one or two sentences for the person who dropped it. */
export type Problem = { file: string; says: string };
type Input = Pick<File, 'name' | 'arrayBuffer'>;

/** Reads one file after the other, so that a hundred of them are never in memory together. One bad file stops nobody. */
export async function readForms(files: Input[], open = openPdf): Promise<{ forms: Form[]; problems: Problem[] }> {
  const forms: Form[] = [];
  const problems: Problem[] = [];
  for (const file of files) {
    try {
      forms.push({ file: file.name, fields: await readForm(await file.arrayBuffer(), open) });
    } catch (error) {
      problems.push({ file: file.name, says: whatWentWrong(error) });
    }
  }
  return { forms, problems };
}

function whatWentWrong(error: unknown): string {
  if (error instanceof CannotRead) return error.message;
  const { name } = error as Error;
  if (name === 'PasswordException') return 'This file has a password. Save a copy without it, and add the copy.';
  if (name === 'InvalidPDFException') return 'This file is damaged, or it is not a PDF.';
  return 'This file could not be read.';
}

// PDF.js describes a field with an object that has no type.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Widget = any;

async function readForm(bytes: ArrayBuffer, open: typeof openPdf): Promise<FormField[]> {
  const task = await open(bytes);
  try {
    const pdf = await task.promise;
    const fields = new Map<string, FormField & { choices: Set<string> }>();
    let text = false;
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      for (const a of (await page.getAnnotations()) as Widget[]) {
        if (a.subtype !== 'Widget' || !a.fieldName || a.pushButton || a.fieldType === 'Sig') continue;
        const field = fieldOf(a, n, page.view);
        const there = fields.get(field.name);
        if (!there) fields.set(field.name, { ...field, choices: new Set([a.exportValue]) });
        else {
          // The same field in a second place: one column, and every place has to show it.
          there.shown.push(...field.shown);
          there.choices.add(a.exportValue);
          // Each tick box knows only about itself, so the ticked one answers for all with this name.
          if (field.tick && field.value !== 'Off') there.value = field.value;
          if (there.hidden && !field.hidden) Object.assign(there, { hidden: false, page: n, box: field.box });
        }
      }
      if (!fields.size) text ||= (await page.getTextContent()).items.length > 0;
      page.cleanup();
    }
    if (!fields.size) {
      if (((await pdf.getMetadata()).info as { IsXFAPresent?: boolean }).IsXFAPresent)
        throw new CannotRead(
          'This form was made with Adobe LiveCycle, in a format that is not read here. Open it in Adobe Acrobat.',
        );
      throw new CannotRead(
        text
          ? 'This file has no form fields: the answers are printed into the page.'
          : 'This file is a scan or a photo. It has no form fields.',
      );
    }
    const all = [...fields.values()].sort(byPlace);
    // A file can tell the program that opens it to draw every field again. PDF.js gives no text for the page then, for
    // none of the fields. So one field with text is the proof that an empty place on the page is really empty.
    const drawn = all.some(({ shown }) => shown.some(Boolean));
    return all.map(({ choices, ...field }) => {
      if (!drawn) field.shown = [];
      if (!field.tick) return field;
      const off = field.value === 'Off';
      // Several boxes with one name are a choice: the name of the ticked one is the answer. A single box is yes or no.
      if (choices.size > 1) return { ...field, tick: false, value: off ? '' : field.value };
      return { ...field, value: off ? 'No' : 'Yes' };
    });
  } finally {
    await task.destroy();
  }
}

const tidy = (text: string) => text.replace(/\r\n?/g, '\n').trim();

function fieldOf(a: Widget, page: number, [left, bottom, right, top]: number[]): FormField {
  const [x1, y1, x2, y2] = a.rect;
  const corners = [
    { x: x1 - left!, y: top! - y2 },
    { x: x2 - left!, y: top! - y1 },
  ];
  const box = boxAround(corners, { width: right! - left!, height: top! - bottom! });
  return {
    name: a.fieldName,
    title: tidy(a.alternativeText ?? ''),
    value: valueOf(a),
    // shortcut: text fields only, PDF.js does not say what the page shows for a list, draw the page when that matters
    shown: a.fieldType === 'Tx' && a.hasAppearance ? [tidy((a.textContent ?? []).join('\n'))] : [],
    // 2 and 32 are "hidden" and "no view" in the PDF standard. Others make the field so small that nobody sees it.
    hidden: !box || !!(a.annotationFlags & (2 | 32)),
    tick: !!a.checkBox,
    ...formatOf(a.actions?.get('Format')?.[0]),
    page,
    box,
  };
}

function valueOf(a: Widget): string {
  const value = a.fieldValue ?? '';
  if (a.checkBox) return value ? String(value) : 'Off';
  if (a.radioButton) return value === 'Off' ? '' : String(value);
  if (!Array.isArray(value)) return tidy(String(value));
  // A list stores a short code and shows a word. The word is what the person chose.
  const word = (code: string) =>
    a.options?.find((o: { exportValue: string }) => o.exportValue === code)?.displayValue ?? code;
  return value.map(word).join('; ');
}

/** The scripts that Adobe Acrobat writes when somebody picks a format for a field. They are read here, never run. */
function formatOf(script?: string): Pick<FormField, 'format'> {
  if (!script) return {};
  const date = /^\s*AFDate_FormatEx\s*\(\s*["']([^"']*)/.exec(script)?.[1]?.toLowerCase() ?? '';
  if (/d.*m|m.*d/.test(date)) return { format: { is: 'date', first: /d.*m/.test(date) ? 'day' : 'month' } };
  const style = /^\s*AFNumber_Format\s*\(\s*\d+\s*,\s*(\d)/.exec(script)?.[1];
  if (style) return { format: { is: 'number', sign: style === '2' || style === '3' ? ',' : '.' } };
  return { format: { is: 'other' } };
}
