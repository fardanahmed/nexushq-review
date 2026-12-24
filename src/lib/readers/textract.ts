import { boxAround, CannotRead, list, lowest, reading, share, words, type Json, type Reading } from './shape.ts';

/**
 * Amazon Textract, AnalyzeDocument with FORMS.
 * A form field is a KEY block that points to a VALUE block, and both point to their words.
 * https://docs.aws.amazon.com/textract/latest/dg/how-it-works-kvp.html
 * https://docs.aws.amazon.com/textract/latest/dg/API_Block.html
 */
export function readTextract(json: Json): Reading {
  // A long document comes in several answers. They may be put into one list.
  const blocks = [json].flat().flatMap((part) => list(part?.Blocks));
  const byId = new Map<string, Json>(blocks.map((block) => [block.Id, block]));
  const linked = (block: Json, type: string): Json[] =>
    list(block.Relationships)
      .filter((link) => link.Type === type)
      .flatMap((link) => (Array.isArray(link.Ids) ? link.Ids : []))
      .flatMap((id) => byId.get(id) ?? []);
  const parts = (block: Json) =>
    linked(block, 'CHILD').filter((b) => b.BlockType === 'WORD' || b.BlockType === 'SELECTION_ELEMENT');
  const say = (block: Json) =>
    block.BlockType === 'WORD' ? words(block.Text) : block.SelectionStatus === 'SELECTED' ? 'Selected' : 'Not selected';
  const text = (block: Json) => parts(block).map(say).join(' ');
  const place = ({ Geometry }: Json) => {
    const { Left, Top, Width, Height } = Geometry?.BoundingBox ?? {};
    return boxAround([
      { x: Left, y: Top },
      { x: Left + Width, y: Top + Height },
    ]);
  };

  const keys = blocks.filter((b) => b.BlockType === 'KEY_VALUE_SET' && [b.EntityTypes].flat().includes('KEY'));
  if (!keys.length) {
    throw new CannotRead(
      'This is from Textract, but it has no form fields. Ask Textract for forms: AnalyzeDocument with the feature FORMS.',
    );
  }
  const rows = keys.map((key) => {
    const values = linked(key, 'VALUE');
    // The number on the VALUE block is about the field, the numbers on its words are about the letters.
    const numbers = values.flatMap((value) => [value, ...parts(value)]).map((b) => share(b.Confidence, 100));
    return {
      name: text(key),
      value: values.map(text).join(' ').trim(),
      confidence: lowest(numbers),
      page: key.Page ?? 1,
      box: (values.length === 1 ? place(values[0]) : null) ?? place(key),
    };
  });
  // Textract gives places as shares of the page, and never the size of the page.
  const pages = blocks.filter((b) => b.BlockType === 'PAGE').map(() => ({ width: null, height: null }));
  return reading('Amazon Textract', pages, rows);
}
