import { readAzure } from './azure.ts';
import { readGoogle } from './google.ts';
import { readPlain } from './plain.ts';
import { CannotRead, type Json, type Reading, type Size } from './shape.ts';
import { readTesseract, readTesseractTable } from './tesseract.ts';
import { readTextract } from './textract.ts';

export * from './shape.ts';

/** Finds out which reader wrote this, and turns it into fields. `picture` is the size of the page picture, if there is one. */
export function read(source: string, picture?: Size): Reading {
  const text = source.replace(/^\uFEFF/, '').trim();
  if (!text) throw new CannotRead('This file is empty.');
  if (/^level\tpage_num\t/.test(text)) return readTesseractTable(text);
  let json: Json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new CannotRead('This is not JSON. Save the answer of the reader as it came, without anything around it.');
  }
  if (!json || typeof json !== 'object') throw new CannotRead('There are no fields in this file.');
  const first = Array.isArray(json) ? json[0] : json;
  if (first?.ExpenseDocuments || first?.IdentityDocuments) {
    throw new CannotRead(
      'This is from Textract, but for invoices or identity cards. Only its forms are read here so far.',
    );
  }
  if (Array.isArray(first?.Blocks)) return readTextract(json);
  if (json.analyzeResult || json.status || json.keyValuePairs || (json.modelId && json.pages)) return readAzure(json);
  if (json.document || json.entities || (Array.isArray(json.pages) && !json.fields)) return readGoogle(json);
  if (json.data?.blocks !== undefined || json.data?.words || json.blocks !== undefined || Array.isArray(json.words)) {
    return readTesseract(json, picture);
  }
  return readPlain(json);
}
