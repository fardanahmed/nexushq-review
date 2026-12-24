import assert from 'node:assert/strict';
import { test } from 'node:test';
import { read } from '../src/lib/readers/index.ts';
import {
  latest,
  repeats,
  asked,
  bothDates,
  changes,
  doubts,
  outcome,
  percent,
  picked,
  possible,
  results,
  spotChecks,
  toCsv,
  toJson,
  type Entry,
  type Job,
  type Kind,
} from '../src/lib/review.ts';

const reading = read(
  JSON.stringify({
    reader: 'Test',
    fields: [
      { name: 'Parcels', value: '29', confidence: 0.54 },
      { name: 'Receiver', value: 'Sam Rehman', confidence: 0.97 },
      { name: 'Delivered on', value: '03/04/2026', confidence: 0.99 },
      { name: 'Signature', value: '' },
    ],
  }),
);
const [parcels, receiver, delivered, signature] = reading.fields as [
  (typeof reading.fields)[0],
  ...typeof reading.fields,
];
const say = (field: { id: string }, answer: string | null, who = 'Ann', at = '2026-12-24T10:00:00.000Z'): Entry => ({
  field: field.id,
  who,
  at,
  answer,
});
const job = (log: Entry[], two: string[] = []): Job => ({ reading, limit: 0.9, two, log, every: 0, seed: 1 });

test('a date that can be read both ways is in doubt, however sure the reader is', () => {
  assert.deepEqual(bothDates('03/04/2026'), ['3 April 2026', '4 March 2026']);
  assert.deepEqual(bothDates(' 3.4.26 '), ['3 April 26', '4 March 26']);
  for (const one of [
    '27/11/26',
    '11/27/2026',
    '04/04/2026',
    '2026-03-04',
    '03/04',
    '0/4/2026',
    '13/13/2026',
    '03/04-2026',
    '',
    'no 03/04/2026',
  ])
    assert.equal(bothDates(one), null, one);
  assert.deepEqual(doubts(delivered!, 0.9), ['day and month could be swapped']);
  assert.deepEqual(doubts(delivered!, 1), ['the reader says 99 %', 'day and month could be swapped']);
});

test('doubt: below the limit, or no number at all', () => {
  assert.deepEqual(doubts(parcels, 0.9), ['the reader says 54 %']);
  assert.deepEqual(doubts(parcels, 0.54), []);
  assert.deepEqual(doubts(receiver!, 0.9), []);
  assert.deepEqual(doubts(signature!, 0), ['the reader gives no number']);
  assert.deepEqual([percent(0.8999), percent(0.57), percent(1), percent(0)], ['89 %', '57 %', '100 %', '0 %']);
});

test('one person is enough, and the last answer counts', () => {
  assert.equal(outcome(parcels, []).status, 'open');
  const log = [say(parcels, '29'), say(receiver!, 'x'), say(parcels, '24', 'Ben')];
  assert.deepEqual(outcome(parcels, log), { status: 'done', answers: [log[2]] });
  assert.equal(outcome(parcels, [say(parcels, null)]).status, 'done');
});

test('two people: not done after one, not done by one person twice, done when two agree', () => {
  const status = (...log: Entry[]) => outcome(parcels, log, true).status;
  assert.equal(status(say(parcels, '24')), 'second');
  assert.equal(status(say(parcels, '24'), say(parcels, '24')), 'second');
  assert.equal(status(say(parcels, '24'), say(parcels, '24', '  ann ')), 'second');
  assert.equal(status(say(parcels, '24'), say(parcels, ' 24 ', 'Ben')), 'done');
  assert.equal(status(say(parcels, '24'), say(parcels, '29', 'Ben')), 'differ');
  assert.equal(status(say(parcels, '24'), say(parcels, '29', 'Ben'), say(parcels, '24', 'Ben')), 'done');
  // Agreed, then one of them changes their mind.
  assert.equal(status(say(parcels, '24'), say(parcels, '24', 'Ben'), say(parcels, '29', 'Ben')), 'differ');
  assert.equal(status(say(parcels, null), say(parcels, null, 'Ben')), 'done');
  assert.equal(status(say(parcels, null), say(parcels, '', 'Ben')), 'differ');
  assert.equal(status(say(parcels, '24'), say(parcels, '29', 'Ben'), say(parcels, '24', 'Cy')), 'done');
  assert.equal(
    status(say(parcels, '24'), say(parcels, '29', 'Ben'), say(parcels, '24', 'Cy'), say(parcels, '29', 'Di')),
    'differ',
  );
});

test('what stands there, and when nothing new is said', () => {
  const log = [say(parcels, '29'), say(parcels, '24')];
  assert.equal(latest(log, parcels, ' ANN ', true)!.answer, '24');
  assert.equal(latest(log, parcels, 'Ben', true), undefined);
  assert.equal(latest(log, parcels, 'Ben', false)!.answer, '24');
  assert.equal(latest(log, receiver!, 'Ann', false), undefined);
  for (const two of [true, false]) {
    assert.ok(repeats(log, parcels, 'ann', two, ' 24 '));
    assert.ok(
      !repeats(log, parcels, 'Ann', two, '29') &&
        !repeats(log, parcels, 'Ben', two, '24') &&
        !repeats(log, parcels, 'Ann', two, null),
    );
  }
  // Ben has changed it since. For Ann to say 24 again is news, unless each of them has an answer of their own.
  const since = [...log, say(parcels, '20', 'Ben')];
  assert.ok(!repeats(since, parcels, 'Ann', false, '24'));
  assert.ok(repeats(since, parcels, 'Ann', true, '24'));
});

test('what leaves the desk: no value for a field that still waits', () => {
  const rows = (log: Entry[], two?: string[]) => results(job(log, two)).map((r) => [r.name, r.value, r.state]);
  assert.deepEqual(rows([]), [
    ['Parcels', null, 'waits for a person'],
    ['Receiver', 'Sam Rehman', 'not checked by a person'],
    ['Delivered on', null, 'waits for a person'],
    ['Signature', null, 'waits for a person'],
  ]);
  const log = [
    say(parcels, '24'),
    say(delivered!, '3 April 2026'),
    say(signature!, null),
    say(receiver!, 'Sam  Rehman '),
  ];
  assert.deepEqual(rows(log), [
    ['Parcels', '24', 'corrected'],
    ['Receiver', 'Sam Rehman', 'accepted'],
    ['Delivered on', '3 April 2026', 'corrected'],
    ['Signature', null, "can't be read"],
  ]);
  // Marked for two people: waits, also when the reader is sure and one person has agreed.
  assert.deepEqual(rows([], [receiver!.id])[1], ['Receiver', null, 'waits for a person']);
  assert.deepEqual(rows(log, [receiver!.id])[1], ['Receiver', null, 'waits for a person']);
  const both = [...log, say(receiver!, 'Sam Rehman', 'Ben', '2026-12-24T11:00:00.000Z')];
  assert.deepEqual(results(job(both, [receiver!.id]))[1]!.checked_by, ['Ann', 'Ben']);
  assert.equal(results(job(both, [receiver!.id]))[1]!.checked_at, '2026-12-24T11:00:00.000Z');
});

test('the record keeps every answer, and the JSON can be read again', () => {
  const log = [say(parcels, '29'), say(parcels, '24', 'Ben')];
  assert.deepEqual(
    changes(job(log)).map((c) => [c.who, c.field, c.did, c.read, c.answer]),
    [
      ['Ann', 'Parcels', 'accepted', '29', '29'],
      ['Ben', 'Parcels', 'corrected', '29', '24'],
    ],
  );
  const again = read(toJson(job(log)));
  assert.deepEqual(
    again.fields.map((f) => [f.name, f.value]),
    [
      ['Parcels', '24'],
      ['Receiver', 'Sam Rehman'],
      ['Delivered on', ''],
      ['Signature', ''],
    ],
  );
});

test('CSV: quotes, line breaks, and nothing that a spreadsheet would run', () => {
  const csv = (answer: string) =>
    toCsv(job([say(parcels, answer)]))
      .split('\r\n')[1]!
      .split(',corrected')[0];
  assert.equal(csv('a "b", c'), 'Parcels,"a ""b"", c"');
  assert.equal(csv('=HYPERLINK("x")'), `Parcels,"'=HYPERLINK(""x"")"`);
  assert.equal(csv('+44 20 7946 0958'), "Parcels,'+44 20 7946 0958");
  assert.equal(csv('-12.50'), 'Parcels,-12.50');
  assert.equal(csv('@x'), "Parcels,'@x");
  assert.ok(
    toCsv(job([])).startsWith(
      '\uFEFFname,value,state,asked_because,read,confidence,checked_by,checked_at,page\r\nParcels,,waits for a person,doubt,29,0.54,,,1\r\n',
    ),
  );
});

test('spot checks: the share that was asked for, the same ones for the same seed', () => {
  const chosen = (every: number, seed: number) =>
    Array.from({ length: 20_000 }, (_, i) => `f${i + 1}`).filter((id) => picked(id, every, seed));
  for (const [every, seed] of [
    [20, 1],
    [20, 2],
    [5, 7],
    [3, 123456789],
  ] as const) {
    const share = chosen(every, seed).length / 20_000;
    assert.ok(Math.abs(share - 1 / every) < 0.012, `1 in ${every} gave ${share}`);
  }
  assert.deepEqual(chosen(20, 1), chosen(20, 1));
  // Another seed picks others: about 1 in 20 of the 1,000 is in both.
  const [a, b] = [chosen(20, 1), new Set(chosen(20, 2))];
  assert.ok(a.filter((id) => b.has(id)).length < 100);
  assert.equal(chosen(0, 1).length, 0);
  assert.equal(chosen(1, 1).length, 20_000);
});

test('a spot check is only for sure fields, waits like the others, and is counted', () => {
  const all = (log: Entry[], two: string[] = []): Job => ({ ...job(log, two), every: 1 });
  assert.deepEqual(
    reading.fields.map((f) => asked(f, all([]))),
    ['doubt', 'spot check', 'doubt', 'doubt'],
  );
  assert.equal(asked(receiver!, all([], [receiver!.id])), 'two people');
  assert.equal(asked(receiver!, job([])), null);
  const row = (log: Entry[]) => results(all(log))[1]!;
  assert.deepEqual([row([]).value, row([]).state, row([]).asked_because], [null, 'waits for a person', 'spot check']);
  assert.deepEqual(spotChecks(all([say(parcels, '24')])), { looked_at: 0, wrong: 0 });
  assert.deepEqual(spotChecks(all([say(receiver!, 'Sam Rehman')])), { looked_at: 1, wrong: 0 });
  assert.deepEqual(spotChecks(all([say(receiver!, null)])), { looked_at: 1, wrong: 0 });
  assert.deepEqual(spotChecks(all([say(receiver!, 'Sam Rahman')])), { looked_at: 1, wrong: 1 });
  assert.deepEqual(JSON.parse(toJson(all([say(receiver!, 'Sam Rahman')]))).spot_checks, { looked_at: 1, wrong: 1 });
});

test('an impossible value goes to a person, however sure the reader is', () => {
  const [yes, no] = [
    (k: Kind, ...all: string[]) => all.forEach((v) => assert.ok(possible(k, v), `${k} ${v}`)),
    (k: Kind, ...all: string[]) => all.forEach((v) => assert.ok(!possible(k, v), `not ${k} ${v}`)),
  ];
  yes('time', '09:40', '9.40', '23:59', '9:40 am', '');
  no('time', '09:90', '24:00', '0940', 'al', '9:4');
  yes('number', '41', '-12.50', '1,234.50', '1 234,50', "1'234");
  no('number', 'al', '4l', '1,', '62.5 kg', '1..2');
  yes('email', 't.rivera@example.org');
  no('email', 'aiaka@eparnple', 'lena. brandt@example.com', 'a@b@c.de');
  yes(
    'date',
    '03/04/2026',
    '27/11/26',
    '11/27/2026',
    '2026-02-28',
    '29/02/2028',
    '29.2.24',
    '9 Jan 2027',
    '1 Dec',
    'March 4, 2026',
    '4. April 2026',
  );
  no(
    'date',
    '31/02/2026',
    '29/02/2026',
    '13/13/2026',
    '2026-13-01',
    '2026-02-30',
    '/ Bec',
    '31 Apr',
    'Jan 2027',
    '5 Janx 2026',
    '1 Dec 2',
    '0/0/2026',
    '12',
  );
  const time = { ...receiver!, value: '09:90', confidence: 0.99 };
  assert.deepEqual(doubts(time, 0.9, 'time'), ['this is not a time']);
  assert.deepEqual(doubts(time, 0.9), []);
  assert.deepEqual(doubts(time, 0.9, 'email'), ['this is not an email']);
  assert.equal(asked(time, { ...job([]), kinds: { [time.id]: 'time' } }), 'doubt');
  assert.equal(
    results({ ...job([]), reading: { ...reading, fields: [time] }, kinds: { [time.id]: 'time' } })[0]!.value,
    null,
  );
});
