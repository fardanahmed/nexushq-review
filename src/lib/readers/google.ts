import { boxAround, CannotRead, list, reading, share, words, type Field, type Json, type Reading } from './shape.ts';

/**
 * Google Document AI. Extractors fill `entities`, the form parser fills `formFields` on each page.
 * Google leaves out numbers that are 0: a missing x is the left edge, a missing page the first one.
 * A missing confidence may be 0 or not given, nobody can tell, so it stays "not given".
 * https://docs.cloud.google.com/document-ai/docs/reference/rest/v1/Document
 */
export function readGoogle(json: Json): Reading {
  const document = json.document ?? json;
  const pages = list(document.pages).map(({ dimension }) => ({
    width: dimension?.width || null,
    height: dimension?.height || null,
  }));
  // Places in the text count whole characters. JavaScript counts an emoji or a rare Chinese sign as two.
  const letters = Array.from(typeof document.text === 'string' ? document.text : '');
  // The Node client hands out big numbers as objects.
  const index = (value: Json) => Number(value?.low ?? value ?? 0);
  const text = (part: Json) =>
    words(part?.textAnchor?.content) ||
    words(
      list(part?.textAnchor?.textSegments)
        .map((s) => letters.slice(index(s.startIndex), index(s.endIndex)).join(''))
        .join(''),
    );
  const place = (poly: Json, page: number) => {
    const shares = list(poly?.normalizedVertices).map(({ x = 0, y = 0 }) => ({ x, y }));
    const pixels = list(poly?.vertices).map(({ x = 0, y = 0 }) => ({ x, y }));
    return shares.length ? boxAround(shares) : boxAround(pixels, pages[page - 1] ?? { width: null, height: null });
  };

  const rows: Omit<Field, 'id'>[] = [];
  const add = (name: string, entity: Json) => {
    const inside = list(entity.properties);
    // The outer one can say 100 % while the part inside, with the same text, says 1 %. The parts are what was read.
    if (inside.length) return inside.forEach((part) => add(`${name}, ${words(part.type).split('/').pop()}`, part));
    const region = list(entity.pageAnchor?.pageRefs)[0];
    const page = index(region?.page) + 1;
    const value = words(entity.mentionText) || text(entity) || words(entity.normalizedValue?.text);
    rows.push({ name, value, confidence: share(entity.confidence), page, box: place(region?.boundingPoly, page) });
  };
  const entities = list(document.entities);
  const seen = new Map<string, number>();
  for (const entity of entities) {
    const type = words(entity.type);
    const count = (seen.get(type) ?? 0) + 1;
    seen.set(type, count);
    add(entities.filter((other) => words(other.type) === type).length > 1 ? `${type} ${count}` : type, entity);
  }
  if (!rows.length) {
    list(document.pages).forEach((sheet, i) => {
      for (const { fieldName, fieldValue, valueType } of list(sheet.formFields)) {
        const mark = { filled_checkbox: 'Selected', unfilled_checkbox: 'Not selected' }[valueType as string];
        rows.push({
          name: text(fieldName),
          value: mark ?? text(fieldValue),
          confidence: share(fieldValue?.confidence),
          page: i + 1,
          box: place(fieldValue?.boundingPoly, i + 1) ?? place(fieldName?.boundingPoly, i + 1),
        });
      }
    });
  }
  if (!rows.length) {
    throw new CannotRead(
      'This is from Google Document AI, but it has no fields. Use the form parser or an extractor, not plain OCR.',
    );
  }
  return reading('Google Document AI', pages, rows);
}
