import type { Field } from './readers/shape.ts';

/** One field that was read, and whether it was right. */
export type Pair = {
  confidence: number;
  right: boolean;
  /** What the field is for, such as date or code. */ kind?: string;
};
export type Row = {
  limit: number;
  /** Fields below the limit: a person looks at them. */
  check: number;
  checkShare: number;
  /** Wrong fields at or above the limit: nobody looks at them. */
  slip: number;
  /** Of all wrong fields. `null` when there is no wrong one, because then nothing can be said. */
  slipShare: number | null;
};

export const LIMITS = [0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.99];

/** A field without a number is never sure. */
export const unsure = ({ confidence }: Pick<Field, 'confidence'>, limit: number) =>
  confidence === null || confidence < limit;

export function table(pairs: Pair[], limits = LIMITS): Row[] {
  const wrong = pairs.filter(({ right }) => !right).length;
  return limits.map((limit) => {
    const check = pairs.filter((pair) => unsure(pair, limit)).length;
    const slip = pairs.filter((pair) => !pair.right && !unsure(pair, limit)).length;
    return {
      limit,
      check,
      checkShare: pairs.length ? check / pairs.length : 0,
      slip,
      slipShare: wrong ? slip / wrong : null,
    };
  });
}

/** What the table cannot say with this many fields, or `null`. */
export function caution(pairs: Pair[]): string | null {
  const wrong = pairs.filter(({ right }) => !right).length;
  if (!pairs.length) return null;
  if (!wrong) return 'None of these fields is wrong, so this says nothing about mistakes that slip through.';
  // Below 20 wrong fields, a single one moves the share by more than 5 points.
  if (wrong >= 20) return null;
  return `Only ${wrong} of these ${pairs.length} fields ${wrong === 1 ? 'is' : 'are'} wrong. One more or less moves the share that slips through by ${Math.round(100 / wrong)} points. Take more fields before you decide.`;
}

const LINE =
  /^\s*"?\s*(\d+(?:[.,]\d+)?)\s*(%?)\s*"?\s*[,;\t ]\s*"?\s*(right|correct|true|yes|ok|1|wrong|incorrect|false|no|0)\s*"?\s*(?:[,;\t]\s*"?([^",;\t]*?)"?\s*)?$/i;

/** One field a line, "0.93, right" or "93 %; wrong; code". `skipped` are the numbers of the lines that say something else. */
export function parsePairs(text: string): { pairs: Pair[]; skipped: number[] } {
  const skipped: number[] = [];
  const found = text.split(/\r?\n/).flatMap((line, i) => {
    if (!line.trim()) return [];
    const [, number, percent, word, kind] = LINE.exec(line) ?? [];
    const value = Number(number?.replace(',', '.'));
    if (!number || value > 100) {
      // The first line may be the names of the columns.
      if (i > 0 || /\d/.test(line)) skipped.push(i + 1);
      return [];
    }
    return {
      value,
      percent: !!percent,
      right: /^(right|correct|true|yes|ok|1)$/i.test(word!),
      kind: kind?.trim().toLowerCase() || undefined,
    };
  });
  const inPercent = found.some(({ value, percent }) => percent || value > 1);
  return {
    pairs: found.map(({ value, right, kind }) => ({
      confidence: inPercent ? value / 100 : value,
      right,
      ...(kind && { kind }),
    })),
    skipped,
  };
}

/** The kinds that were named, each with its fields, the one with most fields first. */
export function byKind(pairs: Pair[]): [string, Pair[]][] {
  const kinds = new Map<string, Pair[]>();
  for (const pair of pairs) if (pair.kind) kinds.set(pair.kind, [...(kinds.get(pair.kind) ?? []), pair]);
  return [...kinds].sort(([, a], [, b]) => b.length - a.length);
}
