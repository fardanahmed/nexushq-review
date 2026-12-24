// Cuts the official sample answers down to what the readers look at. node scripts/samples.mjs <folder with the originals>
// Where they come from and their licences: tests/samples/README.md
import { readFileSync, writeFileSync } from 'node:fs';
const from = process.argv[2];
const load = (name) => JSON.parse(readFileSync(`${from}/${name}`, 'utf8'));
const save = (name, json) =>
  writeFileSync(new URL(`../tests/samples/${name}`, import.meta.url), JSON.stringify(json, null, 1) + '\n');

const textract = load('aws-intake.json');
save('textract-intake.json', {
  DocumentMetadata: textract.DocumentMetadata,
  Blocks: textract.Blocks.filter((b) =>
    ['PAGE', 'WORD', 'KEY_VALUE_SET', 'SELECTION_ELEMENT'].includes(b.BlockType),
  ).map(({ Geometry, Relationships, ...block }) => ({
    ...block,
    Geometry: { BoundingBox: Geometry.BoundingBox },
    ...(block.BlockType !== 'PAGE' && Relationships && { Relationships }),
  })),
});
const { analyzeResult, ...azure } = load('az-v4.json').responses['200'].body;
const { apiVersion, modelId, documents } = analyzeResult;
const pages = analyzeResult.pages.map(({ pageNumber, angle, width, height, unit }) => ({
  pageNumber,
  angle,
  width,
  height,
  unit,
}));
save('azure-invoice.json', { ...azure, analyzeResult: { apiVersion, modelId, pages, documents } });
const page = ({ pageNumber, dimension, formFields }) => ({ pageNumber, dimension, formFields });
const invoice = load('g-invoice.json');
save('google-invoice.json', { text: invoice.text, pages: invoice.pages.map(page), entities: invoice.entities });
const form = load('g-formparser.json');
save('google-form.json', { document: { mimeType: form.mimeType, text: form.text, pages: form.pages.map(page) } });
