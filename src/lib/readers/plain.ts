import { boxAround, CannotRead, list, reading, share, words, type Json, type Reading } from './shape.ts';

/** Groups and lists are taken apart, so that nothing is left out: "Address, City", "Item 1, Price". */
const apart = (name: string, value: Json): [string, Json][] => {
  const inside = value && typeof value === 'object' ? Object.entries(value) : [];
  if (!inside.length) return [[name, typeof value === 'object' ? null : value]];
  return inside.flatMap(([key, part]) =>
    apart(Array.isArray(value) ? `${name} ${Number(key) + 1}` : `${name}, ${key}`, part),
  );
};

/**
 * Our own shape, for every other reader: { fields: [{ name, value, confidence, page, box: { x, y, w, h } }] }.
 * Only `name` and `value` are needed. A flat { "name": "value" }, as language models write it, is read too.
 */
export function readPlain(json: Json): Reading {
  const given: Json[] | null = Array.isArray(json) ? json : Array.isArray(json.fields) ? json.fields : null;
  if (!given) {
    const flat = Object.entries(json).filter(([, value]) => value === null || typeof value !== 'object');
    if (!flat.length) {
      throw new CannotRead(
        'We do not know this format. Write it as { "fields": [{ "name": "Total", "value": "12.50", "confidence": 0.93 }] }.',
      );
    }
    return reading(
      'JSON',
      [],
      Object.entries(json)
        .flatMap(([name, value]) => apart(name, value))
        .map(([name, value]) => ({ name, value: words(value), confidence: null, page: 1, box: null })),
    );
  }
  if (!given.length) throw new CannotRead('There are no fields in this file.');
  const rows = given.map((field, i) => {
    if (typeof field?.name !== 'string') throw new CannotRead(`Field ${i + 1} has no name.`);
    const { name, value, confidence = null, page = 1, box = null } = field;
    if (value !== null && typeof value === 'object')
      throw new CannotRead(`The value of "${name}" is a list or a group. Give each part its own field.`);
    // Our own shape, so a wrong number is a mistake to repair and not something the reader left out.
    if (confidence !== null && share(confidence) === null) {
      throw new CannotRead(`The confidence of "${name}" has to be a number from 0 to 1.`);
    }
    const place =
      box &&
      boxAround([
        { x: box.x, y: box.y },
        { x: box.x + box.w, y: box.y + box.h },
      ]);
    if (box && !place)
      throw new CannotRead(`The box of "${name}" has to be { x, y, w, h } as shares of the page, 0 to 1.`);
    return { name, value: words(value), confidence, page, box: place };
  });
  const pages = list(json.pages).map(({ width, height }) => ({ width: width || null, height: height || null }));
  return reading(words(json.reader) || 'JSON', pages, rows);
}
