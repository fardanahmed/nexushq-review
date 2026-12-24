import { labelOf, printed, speaks, type Rect } from './labels.ts';
import { openPdf } from './pdf.ts';
import { boxAround, CannotRead, type Box, type Size } from './readers/shape.ts';

/** `open` waits for a person. `text` stays as it was written. */
export type Cell = { value: string; is: 'text' | 'date' | 'number' | 'open' };
/** One field of a filled form. */
export type FormField = {
  name: string;
  /** What the form calls it for people who can't see it. Often empty. */
  title: string;
  /** The words printed beside it, only looked for when the form's own name says nothing. */
  label?: string;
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
      const parts = await readForm(await file.arrayBuffer(), open);
      for (const { pages, fields } of parts) forms.push({ file: file.name + (parts.length > 1 ? pages : ''), fields });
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

/** One field in one place. `on` is what a tick box says when it is ticked. */
type Place = FormField & { on?: string };

/** The forms in a file: nearly always one. */
async function readForm(bytes: ArrayBuffer, open: typeof openPdf): Promise<{ pages: string; fields: FormField[] }[]> {
  const task = await open(bytes);
  try {
    const pdf = await task.promise;
    const pages: Place[][] = [];
    let text = false;
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const view = page.getViewport({ scale: 1 });
      const widgets = ((await page.getAnnotations()) as Widget[]).filter(({ subtype }) => subtype === 'Widget');
      const places = widgets.map(({ rect }): Rect => {
        // The page can be turned. Everything here is as a reader sees it.
        const [x1, y1] = view.convertToViewportPoint(rect[0], rect[1]) as [number, number];
        const [x2, y2] = view.convertToViewportPoint(rect[2], rect[3]) as [number, number];
        return { left: Math.min(x1, x2), top: Math.min(y1, y2), right: Math.max(x1, x2), bottom: Math.max(y1, y2) };
      });
      const silent = (a: Widget) => !speaks(a.fieldName) && !speaks(a.alternativeText ?? '');
      // shortcut: every file is looked at for names, though the table takes those of the first one of its kind. About
      // 11 ms for a W-9, remember them for each kind when stacks of a thousand are usual
      const items =
        widgets.some(silent) || !pages.some(({ length }) => length) ? (await page.getTextContent()).items : [];
      const runs = printed(items, view, places);
      text ||= items.length > 0;
      pages.push(
        widgets.flatMap((a, i) => {
          if (!a.fieldName || a.pushButton || a.fieldType === 'Sig') return [];
          const label = silent(a) ? labelOf(places[i]!, !!a.checkBox, runs, places, view.width) : undefined;
          return [{ ...fieldOf(a, n, places[i]!, view), ...(label && { label }), on: a.exportValue }];
        }),
      );
      page.cleanup();
    }
    if (!pages.flat().length) {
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
    // A file can tell the program that opens it to draw every field again. PDF.js gives no text for the page then, for
    // none of the fields. So one field with text is the proof that an empty place on the page is really empty.
    const drawn = pages.flat().some(({ shown }) => shown.some(Boolean));
    const parts = split(pages);
    return parts.map((part, i) => {
      const [from, to] = [i * part.length + 1, (i + 1) * part.length];
      const fields = inOrder(together(part.flat()));
      if (!drawn) for (const field of fields) field.shown = [];
      return { pages: from === to ? `, page ${from}` : `, pages ${from} to ${to}`, fields };
    });
  } finally {
    await task.destroy();
  }
}

/**
 * People join filled forms into one file before they look for a tool. The fields come again then, either with the same
 * name and another value, which one form can't have, or with a number behind the name: "Applicant [19]".
 */
function split(pages: Place[][]): Place[][][] {
  const base = (name: string) => name.replace(/ \[\d+\]$/, '');
  const keys = pages.map((page) => JSON.stringify([...new Set(page.map(({ name }) => base(name)))].sort()));
  const values = new Map<string, string>();
  const other = pages.flat().some(({ name, value, on }) => {
    // Of a choice, each box says only whether it is the one.
    if (on !== undefined) return false;
    const first = values.get(name) ?? value;
    values.set(name, first);
    return first !== value;
  });
  // Every field of a page is there on an earlier page, and all of them have got a number.
  const copy = (page: Place[], n: number) =>
    page.length > 0 && keys.indexOf(keys[n]!) < n && page.every(({ name }) => name !== base(name));
  if (!other && !pages.some(copy)) return [pages];
  const length = keys.findIndex(
    (_, n) => n > 0 && keys.length % n === 0 && keys.every((key, i) => key === keys[i % n]),
  );
  if (length < 1) throw new CannotRead('This file holds several forms joined together. Add the single files instead.');
  return Array.from({ length: pages.length / length }, (_, i) =>
    pages
      .slice(i * length, (i + 1) * length)
      .map((page) => page.map((field) => ({ ...field, name: base(field.name) }))),
  );
}

/** The same field in a second place is one column, and every place has to show it. */
function together(places: Place[]): FormField[] {
  const fields = new Map<string, FormField & { choices: Set<string | undefined> }>();
  for (const { on, ...field } of places) {
    const there = fields.get(field.name);
    if (!there) {
      fields.set(field.name, { ...field, choices: new Set([on]) });
      continue;
    }
    there.shown.push(...field.shown);
    there.choices.add(on);
    // Each tick box knows only about itself, so the ticked one answers for all with this name.
    if (field.tick && field.value !== 'Off') there.value = field.value;
    if (there.hidden && !field.hidden) Object.assign(there, { hidden: false, page: field.page, box: field.box });
  }
  return [...fields.values()].map(({ choices, ...field }) => {
    if (!field.tick) return field;
    const off = field.value === 'Off';
    if (choices.size === 1) return { ...field, value: off ? 'No' : 'Yes' };
    // Several boxes with one name are a choice: the name of the ticked one is the answer, and the words beside the
    // first one are not the name of the column.
    return { ...field, tick: false, value: off ? '' : field.value, label: undefined };
  });
}

/**
 * Down the page and from left to right, as people read. One row is what starts, or has its middle, at the same height:
 * a tick box beside a taller field, and the first of three fields beside a large one.
 */
function inOrder(fields: FormField[]): FormField[] {
  // A field that can't be seen on the page comes last.
  const place = ({ box }: FormField) => box ?? { x: 0, y: 2, w: 0, h: 0 };
  const rows: FormField[][] = [];
  for (const field of fields.sort((a, b) => a.page - b.page || place(a).y - place(b).y)) {
    const first = rows.at(-1)?.[0];
    const [a, b] = [place(first ?? field), place(field)];
    const apart = Math.min(b.y - a.y, Math.abs(b.y + b.h / 2 - a.y - a.h / 2));
    if (first?.page === field.page && apart <= Math.min(a.h, b.h) / 2) rows.at(-1)!.push(field);
    else rows.push([field]);
  }
  return rows.flatMap((row) => row.sort((a, b) => place(a).x - place(b).x));
}

const tidy = (text: string) => text.replace(/\r\n?/g, '\n').trim();

function fieldOf(a: Widget, page: number, place: Rect, view: Size): FormField {
  const corners = [
    { x: place.left, y: place.top },
    { x: place.right, y: place.bottom },
  ];
  const box = boxAround(corners, view);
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
