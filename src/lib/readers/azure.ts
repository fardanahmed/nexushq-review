import { boxAround, CannotRead, list, reading, share, words, type Field, type Json, type Reading } from './shape.ts';

/**
 * Azure Document Intelligence, REST versions 3 and 4 and what the SDKs return for them.
 * Prebuilt and own models fill `documents`, the general one fills `keyValuePairs`.
 * https://learn.microsoft.com/rest/api/aiservices/document-models/get-analyze-result
 */
export function readAzure(json: Json): Reading {
  if (json.status && json.status !== 'succeeded') {
    throw new CannotRead(
      `Azure had not finished with this document (status "${words(json.status)}"). Get the result again.`,
    );
  }
  const result = json.analyzeResult ?? json;
  if (result.readResults || result.documentResults) {
    throw new CannotRead('This is the old format of Azure (2.x). Versions 3 and 4 are read here.');
  }
  const pages = list(result.pages).map(({ width, height }) => ({ width: width || null, height: height || null }));

  // A field over two lines has one region, a field over two pages has two. The first one is shown.
  const place = (part: Json) => {
    const region = list(part?.boundingRegions)[0];
    const shape: Json[] = region?.polygon ?? region?.boundingBox ?? [];
    // Pairs in the SDK, one flat list of x and y in the REST answer.
    const points =
      typeof shape[0] === 'number' ? shape.flatMap((x, i) => (i % 2 ? [] : { x, y: shape[i + 1] })) : list(shape);
    const page = region?.pageNumber ?? 1;
    return { page, box: boxAround(points, pages[page - 1] ?? { width: null, height: null }) };
  };

  const rows: Omit<Field, 'id'>[] = [];
  const add = (name: string, field: Json) => {
    // A field of the model that is not on the page is `null`, or an empty list. It has to be seen, so it stays.
    field = field && typeof field === 'object' ? field : {};
    const items = field.valueArray ?? field.values;
    const inside = field.valueObject ?? field.properties;
    if (Array.isArray(items) && items.length) return items.forEach((item, i) => add(`${name} ${i + 1}`, item));
    if (inside && Object.keys(inside).length)
      return Object.entries(inside).forEach(([key, part]) => add(`${name}, ${key}`, part));
    // What is worked out and not printed on the page, such as the language, has no `content`.
    const typed = Object.entries(field).find(
      ([key, value]) => key.startsWith('value') && typeof value !== 'object',
    )?.[1];
    const mark = field.valueSelectionMark ?? field.valueSignature;
    rows.push({
      name,
      value: words(mark ?? field.content ?? typed),
      confidence: share(field.confidence),
      ...place(field),
    });
  };
  for (const doc of list(result.documents))
    for (const [name, field] of Object.entries(doc.fields ?? {})) add(name, field);
  if (!rows.length) {
    for (const { key, value, confidence } of list(result.keyValuePairs)) {
      const region = place(list(value?.boundingRegions).length ? value : key);
      rows.push({ name: words(key?.content), value: words(value?.content), confidence: share(confidence), ...region });
    }
  }
  if (!rows.length) {
    throw new CannotRead(
      'This is from Azure, but it has no fields. Use a prebuilt or an own model, or ask the layout model for keyValuePairs.',
    );
  }
  return reading('Azure Document Intelligence', pages, rows);
}
