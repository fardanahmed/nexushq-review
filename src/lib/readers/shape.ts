/** Places on a page are shares of its width and height, 0 to 1. */
export type Box = { x: number; y: number; w: number; h: number };
/** `null` means that the reader did not give it. It never becomes a number, because 0 and 100 % both say something. */
export type Field = {
  id: string;
  name: string;
  value: string;
  confidence: number | null;
  page: number;
  box: Box | null;
};
export type Size = { width: number | null; height: number | null };
export type Reading = {
  reader: string;
  pages: Size[];
  fields: Field[];
  /** Something the person has to know about this file. */
  note?: string;
};

/** The message is one or two sentences for the person who opened the file. */
export class CannotRead extends Error {}

// What comes in was made by another program: anything can be missing, or of another kind.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

export const list = (value: Json): Json[] =>
  Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : [];

export const words = (value: Json): string =>
  typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim()
    : typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : '';

export const share = (value: Json, of = 1): number | null =>
  typeof value === 'number' && value >= 0 && value <= of ? value / of : null;

/** The lowest one counts: a value is as sure as its worst part. One part without a number, and the whole has none. */
export const lowest = (values: (number | null)[]): number | null =>
  values.length === 0 || values.includes(null) ? null : Math.min(...(values as number[]));

export function boxAround(points: { x: Json; y: Json }[], size: Size = { width: 1, height: 1 }): Box | null {
  if (!points.length || !size.width || !size.height) return null;
  const xs = points.map(({ x }) => x / size.width!);
  const ys = points.map(({ y }) => y / size.height!);
  const [left, top, right, bottom] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  // Readers go over the edge by a hair. Further out it belongs to another page or another picture.
  if (!(left >= -0.02 && top >= -0.02 && right <= 1.02 && bottom <= 1.02 && right > left && bottom > top)) return null;
  const x = Math.max(0, left);
  const y = Math.max(0, top);
  return { x, y, w: Math.min(1, right) - x, h: Math.min(1, bottom) - y };
}

/** Fields on one line of a form are never at exactly the same height, so 2 % of the page counts as one line. */
const line = ({ box }: Pick<Field, 'box'>) => (box ? Math.round((box.y + box.h / 2) * 50) : 99);

/** Down the page and from left to right, as people read. Readers have an order of their own. Without a place: last. */
export const byPlace = (a: Pick<Field, 'page' | 'box'>, b: Pick<Field, 'page' | 'box'>) =>
  a.page - b.page || line(a) - line(b) || (a.box?.x ?? 0) - (b.box?.x ?? 0);

export function reading(reader: string, pages: Size[], rows: Omit<Field, 'id'>[]): Reading {
  const fields = rows
    .map((row, i) => ({
      ...row,
      // Counted before sorting, so a field keeps its id when its place becomes known later.
      id: `f${i + 1}`,
      name: row.name.replace(/\s*:$/, '') || 'No name given',
      // A damaged number must not make a list of a billion pages.
      page: Number.isInteger(row.page) && row.page > 0 && row.page <= 100_000 ? row.page : 1,
    }))
    .sort(byPlace);
  const count = Math.max(1, pages.length, fields.at(-1)?.page ?? 1);
  return { reader, pages: Array.from({ length: count }, (_, i) => pages[i] ?? { width: null, height: null }), fields };
}
