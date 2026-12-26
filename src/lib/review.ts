import type { Field, Reading } from './readers/shape.ts';
import { unsure } from './threshold.ts';

/** One person's answer for one field. `null`: it can't be read. The list of these is the record, nothing is taken out of it. */
export type Entry = { field: string; who: string; at: string; answer: string | null };
export type Status = 'open' | 'second' | 'differ' | 'done';

const months = 'January February March April May June July August September October November December'.split(' ');

/**
 * `first`: what comes first in the text, when it could have been the other one. `weekday`: the real one, when the text
 * names another.
 */
export type Day = { y?: number; m: number; d: number; first?: 'day' | 'month'; weekday?: string };

const weekdays = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');
const starts = (names: string[], short = '') =>
  names.findIndex((name) => name.toLowerCase().startsWith(short.toLowerCase()));

// shortcut: two digits are read as Excel does, 29 is 2029 and 30 is 1930, ask when a form has later years
export const fullYear = (y: number) => (y < 30 ? y + 2000 : y < 100 ? y + 1900 : y);

/** Every day that a text can mean. Only a date such as 03/04/2026 has two of them. */
export function days(value: string): Day[] {
  const [, name, rest] = /^([a-z]{3,9})\.?,?\s+(.+)$/i.exec(value.trim()) ?? [];
  const weekday = name ? starts(weekdays, name) : -1;
  if (weekday < 0) return plainDays(value.trim());
  const all = plainDays(rest!).map((day) => {
    const real = new Date(Date.UTC(fullYear(day.y ?? 0), day.m - 1, day.d)).getUTCDay();
    return real === weekday || day.y === undefined ? day : { ...day, weekday: weekdays[real]! };
  });
  // Friday 03/04/2026 can only be in April: 4 March is a Wednesday.
  const fits = all.filter((day) => !day.weekday);
  return fits.length ? fits : all;
}

function plainDays(text: string): Day[] {
  const real = ({ y = 2024, m, d }: Day) =>
    m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y < 100 ? y + 2000 : y, m, 0)).getUTCDate();
  const [, y, , m, d] = /^(\d{4})([-/.])(\d\d?)\2(\d\d?)$/.exec(text)?.map(Number) ?? [];
  if (y) return [{ y, m: m!, d: d! }].filter(real);
  const [, a, b, c] = /^(\d\d?)[/.-](\d\d?)[/.-](\d{4}|\d\d)$/.exec(text)?.map(Number) ?? [];
  if (a !== undefined) {
    if (a === b) return [{ y: c!, m: a, d: a }].filter(real);
    return [
      { y: c!, m: b!, d: a, first: 'day' as const },
      { y: c!, m: a, d: b!, first: 'month' as const },
    ].filter(real);
  }
  // shortcut: English names of months only, others go to a person, add names when somebody needs them
  const [, before, name, after, year] =
    /^(?:(\d\d?)(?:st|nd|rd|th)?)?\.?[ -]?(?:of )?([a-z]{3,9})\.?[ -]?(?:(\d\d?)(?:st|nd|rd|th)?)?,?(?:[ -](\d{4}|\d\d))?$/i.exec(
      text,
    ) ?? [];
  const month = name ? starts(months, name) + 1 : 0;
  if (!before === !after) return [];
  return [{ ...(year && { y: Number(year) }), m: month, d: Number(before ?? after) }].filter(real);
}

export const say = ({ y, m, d }: Day) =>
  `${d} ${months[m - 1]}${y === undefined ? '' : ` ${String(y).padStart(2, '0')}`}`;

/** 03/04/2026 is two dates. Returns both, or `null` when there is only one way to read it. */
export function bothDates(value: string): [string, string] | null {
  const [one, two] = /(^|\s)\d+([/.-])\d+\2\d+\s*$/.test(value) ? days(value) : [];
  return one && two ? [say(one), say(two)] : null;
}

/** Cut and not rounded: 89.9 % must not look like 90 % beside a limit of 90 %. */
export const percent = (share: number) => `${Math.floor(Number((share * 100).toFixed(6)))} %`;

export const KINDS = ['date', 'time', 'amount', 'number', 'code', 'email'] as const;
export type Kind = (typeof KINDS)[number];

/**
 * False when the value cannot be what the field is for: 09:90 is no time. An empty value is not judged here.
 * An amount has two decimals, 1,791.93. A code has capitals and digits, CZ-97993, and at least one digit.
 */
export function possible(kind: Kind, value: string): boolean {
  const text = value.trim();
  if (!text) return true;
  if (kind === 'time') return /^([01]?\d|2[0-3])[:.][0-5]\d(\s?[ap]\.?m\.?)?$/i.test(text);
  if (kind === 'amount')
    return /^\D{0,4}[+-]?(\d+|\d{1,3}(?:([ .,'\u00a0])\d{3})(?:\2\d{3})*(?!\2))[.,]\d\d(\s?[^\d\s]{1,3})?$/.test(text);
  if (kind === 'code') return /^(?=.*\d)[A-Z\d]+([-/. ][A-Z\d]+)*$/.test(text);
  if (kind === 'number') return /^[+-]?\d+([ .,'\u00a0]\d+)*$/.test(text);
  if (kind === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);
  return days(text).some(({ weekday }) => !weekday);
}

/** Why a person has to look at this field. Empty: nobody has to. `kind` comes from whoever set up the form, never from a guess. */
export function doubts(field: Field, limit: number, kind?: Kind): string[] {
  // Nobody found anything there. Whatever number comes with it, a person has to look.
  if (!field.value.trim()) return ['not found'];
  const reasons = [];
  if (field.confidence === null) reasons.push('the software gave no number');
  else if (unsure(field, limit)) reasons.push(`the software was ${percent(field.confidence)} sure`);
  if (kind && !possible(kind, field.value)) reasons.push(`this is not ${/^[ae]/.test(kind) ? 'an' : 'a'} ${kind}`);
  if (bothDates(field.value)) reasons.push('day and month could be swapped');
  return reasons;
}

/**
 * Picks one in `every` fields, 0 for none. The same seed picks the same fields, whatever the limit is.
 * "Check what the reader was not sure about" fails without a sound when the scanner or the light changes, because then
 * the reader is sure and wrong. A few of its sure fields, taken at random, show that.
 */
export function picked(id: string, every: number, seed: number): boolean {
  if (!every) return false;
  let n = 2166136261;
  for (const letter of `${seed} ${id}`) n = Math.imul(n ^ letter.codePointAt(0)!, 16777619);
  n = Math.imul(n ^ (n >>> 16), 2246822507);
  n = Math.imul(n ^ (n >>> 13), 3266489909);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32 < 1 / every;
}

const MISSING = 'missing:';

/**
 * Adds the fields that have to be there and are not. A reader may say nothing at all about a field that it did not find.
 * One that somebody has answered stays, also when its name is taken off the list again.
 */
export function withExpected(reading: Reading, names: string[], log: Entry[] = []): Reading {
  const there = new Set(reading.fields.map(({ name }) => person(name)));
  const answered = log.filter((e) => e.field.startsWith(MISSING)).map((e) => e.field.slice(MISSING.length));
  // The answers belong to the name as it was first written.
  const first = (name: string) => answered.find((other) => person(other) === person(name)) ?? name;
  const wanted = [...names.map(first), ...answered];
  const missing = wanted.map(tidy).filter((name) => name && !there.has(person(name)) && there.add(person(name)));
  if (!missing.length) return reading;
  const fields = missing.map((name) => ({ id: MISSING + name, name, value: '', confidence: null, page: 1, box: null }));
  return { ...reading, fields: [...reading.fields, ...fields] };
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const person = (name: string) => tidy(name).toLowerCase();
const key = ({ answer }: Entry) => (answer === null ? null : tidy(answer));

/**
 * Where a field stands. With `two`, two different people have to give the same answer. Only the last answer of
 * each person counts, so either of them can look again when they differ.
 */
export function outcome(field: Field, log: Entry[], two = false): { status: Status; answers: Entry[] } {
  const answers = [...new Map(log.filter((e) => e.field === field.id).map((e) => [person(e.who), e])).values()];
  if (!answers.length) return { status: 'open', answers };
  if (!two) return { status: 'done', answers: [log.findLast((e) => e.field === field.id)!] };
  const agreed = answers.filter((e) => answers.some((other) => other !== e && key(other) === key(e)));
  if (agreed.length && agreed.every((e) => key(e) === key(agreed[0]!))) return { status: 'done', answers: agreed };
  return { status: answers.length > 1 ? 'differ' : 'second', answers };
}

/** The answer that stands for this field. With `two`, each person has their own, and does not see the other one. */
export const latest = (log: Entry[], field: Field, who: string, two: boolean) =>
  log.findLast((e) => e.field === field.id && (!two || person(e.who) === person(who)));

/** Whether this person says again what stands there from them: then there is nothing new to write down. */
export function repeats(log: Entry[], field: Field, who: string, two: boolean, answer: string | null): boolean {
  const last = latest(log, field, who, two);
  return !!last && person(last.who) === person(who) && key(last) === (answer === null ? null : tidy(answer));
}

const kind = (field: Field, entry: Entry) =>
  entry.answer === null ? "can't be read" : tidy(entry.answer) === tidy(field.value) ? 'accepted' : 'corrected';

export type Job = {
  reading: Reading;
  limit: number;
  /** For one kind of field, instead of `limit`: a reader can be right and still never say more than 93 % for a code. */
  limits?: Partial<Record<Kind, number>>;
  two: string[];
  /** What a field is for, by its id. */
  kinds?: Record<string, Kind>;
  log: Entry[];
  /** One in how many sure fields a person looks at as well. 0 for none. */
  every: number;
  seed: number;
};

export const limitFor = (kind: Kind | undefined, { limit, limits }: Pick<Job, 'limit' | 'limits'>) =>
  (kind && limits?.[kind]) ?? limit;

/** Why a person is asked. Doubt comes first: a spot check is only for what would have gone through. */
export function asked(
  field: Field,
  { limit, limits, two, kinds, every, seed }: Omit<Job, 'reading' | 'log'>,
): 'doubt' | 'two people' | 'spot check' | null {
  const kind = kinds?.[field.id];
  if (doubts(field, limitFor(kind, { limit, limits }), kind).length) return 'doubt';
  if (two.includes(field.id)) return 'two people';
  return picked(field.id, every, seed) ? 'spot check' : null;
}

export function spotChecks(job: Job) {
  const done = job.reading.fields
    .filter((field) => asked(field, job) === 'spot check')
    .map((field) => ({ field, ...outcome(field, job.log) }))
    .filter(({ status }) => status === 'done');
  return {
    looked_at: done.length,
    wrong: done.filter(({ field, answers }) => kind(field, answers[0]!) === 'corrected').length,
  };
}

/** What leaves the desk. A field that still waits for a person has no value, so that nobody takes the doubt for an answer. */
export function results(job: Job) {
  const { reading, two, log } = job;
  return reading.fields.map((field) => {
    const pair = two.includes(field.id);
    const { status, answers } = outcome(field, log, pair);
    const why = asked(field, job);
    const passed = !why;
    const done = status === 'done' ? answers[0]! : null;
    return {
      name: field.name,
      kind: job.kinds?.[field.id] ?? null,
      value: done ? done.answer && tidy(done.answer) : passed ? field.value : null,
      state: done ? kind(field, done) : passed ? 'not checked by a person' : 'waits for a person',
      asked_because: why,
      read: field.value,
      confidence: field.confidence,
      checked_by: done ? answers.map((e) => tidy(e.who)) : [],
      checked_at: done ? answers.at(-1)!.at : null,
      page: field.page,
      box: field.box,
    };
  });
}

/** The record in words: who did what, when. */
export const changes = ({ reading, log }: Pick<Job, 'reading' | 'log'>) =>
  log.map((entry) => {
    const field = reading.fields.find((f) => f.id === entry.field)!;
    return {
      at: entry.at,
      who: tidy(entry.who),
      field: field.name,
      did: kind(field, entry),
      read: field.value,
      answer: entry.answer && tidy(entry.answer),
    };
  });

export const toJson = (job: Job) =>
  JSON.stringify(
    {
      reader: job.reading.reader,
      limit: job.limit,
      limits: job.limits,
      spot_checks: spotChecks(job),
      pages: job.reading.pages,
      fields: results(job),
      changes: changes(job),
    },
    null,
    2,
  );

/** A spreadsheet runs cells that start with = + - or @. What stands on a page must not do that, plain numbers and a single dash may stay. */
export const cell = (value: unknown) => {
  let text = Array.isArray(value) ? value.join(' and ') : String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text) && !/^([+-]?\d+([.,]\d+)?|-)$/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

export function toCsv(job: Job): string {
  const columns = [
    'name',
    'kind',
    'value',
    'state',
    'asked_because',
    'read',
    'confidence',
    'checked_by',
    'checked_at',
    'page',
  ] as const;
  return csv([[...columns], ...results(job).map((row) => columns.map((c) => row[c]))]);
}

/** The mark at the start tells Excel that this is UTF-8. */
export const csv = (rows: unknown[][]) => `\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
