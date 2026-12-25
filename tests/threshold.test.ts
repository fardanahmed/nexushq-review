import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byKind, caution, parsePairs, table, unsure, type Pair } from '../src/lib/threshold.ts';

// Ten fields, three of them wrong: at 0.40, 0.70 and 0.95.
const ten: Pair[] = [
  [0.4, false],
  [0.55, true],
  [0.7, false],
  [0.8, true],
  [0.85, true],
  [0.9, true],
  [0.92, true],
  [0.95, false],
  [0.97, true],
  [0.99, true],
].map(([confidence, right]) => ({ confidence, right }) as Pair);

test('the table, worked out by hand', () => {
  assert.deepEqual(table(ten, [0, 0.5, 0.7, 0.9, 0.96, 1]), [
    { limit: 0, check: 0, checkShare: 0, slip: 3, slipShare: 1 },
    { limit: 0.5, check: 1, checkShare: 0.1, slip: 2, slipShare: 2 / 3 },
    // 0.70 is not below 0.70, so nobody checks it.
    { limit: 0.7, check: 2, checkShare: 0.2, slip: 2, slipShare: 2 / 3 },
    { limit: 0.9, check: 5, checkShare: 0.5, slip: 1, slipShare: 1 / 3 },
    { limit: 0.96, check: 8, checkShare: 0.8, slip: 0, slipShare: 0 },
    { limit: 1, check: 10, checkShare: 1, slip: 0, slipShare: 0 },
  ]);
});

test('without a wrong field nothing is said about mistakes, and without fields nothing at all', () => {
  assert.deepEqual(table([{ confidence: 0.9, right: true }], [0.5])[0], {
    limit: 0.5,
    check: 0,
    checkShare: 0,
    slip: 0,
    slipShare: null,
  });
  assert.deepEqual(table([], [0.5])[0], { limit: 0.5, check: 0, checkShare: 0, slip: 0, slipShare: null });
  assert.match(caution([{ confidence: 0.9, right: true }])!, /says nothing about mistakes/);
  assert.equal(caution([]), null);
});

test('few wrong fields: says how much one of them moves the result', () => {
  assert.match(caution(ten)!, /Only 3 of these 10 fields are wrong.*by 33 points/);
  assert.match(caution([ten[0]!, ten[1]!])!, /Only 1 of these 2 fields is wrong.*by 100 points/);
  const many = (wrong: number) => Array.from({ length: 400 }, (_, i) => ({ confidence: 0.5, right: i >= wrong }));
  assert.match(caution(many(19))!, /by 5 points/);
  assert.equal(caution(many(20)), null);
});

test('a field without a number is never sure', () => {
  assert.equal(unsure({ confidence: null }, 0), true);
  assert.equal(unsure({ confidence: 0 }, 0), false);
  assert.equal(unsure({ confidence: 0.9 }, 0.9), false);
  assert.equal(unsure({ confidence: 0.8999 }, 0.9), true);
});

test('pairs as people paste them', () => {
  const pairs = (text: string) => parsePairs(text).pairs.map(({ confidence, right }) => [confidence, right]);
  assert.deepEqual(pairs('0.93, right\n0.4,wrong\n\n'), [
    [0.93, true],
    [0.4, false],
  ]);
  assert.deepEqual(pairs('confidence\tcorrect\r\n0.93\tTRUE\r\n0.40\tFALSE\r\n'), [
    [0.93, true],
    [0.4, false],
  ]);
  assert.deepEqual(pairs('"0.5","1"\n"1","0"'), [
    [0.5, true],
    [1, false],
  ]);
  assert.deepEqual(pairs('0,93;yes\n0,4;no'), [
    [0.93, true],
    [0.4, false],
  ]);
  // One number above 1 and all of them are percent, also the 1.
  assert.deepEqual(pairs('93 %; right\n40 %; wrong\n1; wrong'), [
    [0.93, true],
    [0.4, false],
    [0.01, false],
  ]);
  assert.deepEqual(parsePairs('confidence,right?\n0.9,right\n0.9 maybe\n0.8\n130, right\nabc'), {
    pairs: [{ confidence: 0.9, right: true }],
    skipped: [3, 4, 5, 6],
  });
  assert.deepEqual(pairs('0.9 %, wrong'), [[0.9 / 100, false]]);
  // Percent without the sign.
  assert.deepEqual(pairs('93, right\n1, wrong'), [
    [0.93, true],
    [0.01, false],
  ]);
  // The first line is no heading when it has a number.
  assert.deepEqual(parsePairs('0.9 maybe').skipped, [1]);
  assert.deepEqual(parsePairs(''), { pairs: [], skipped: [] });
});

test('the kind may stand at the end of a line, and each kind is counted for itself', () => {
  const { pairs: all, skipped } = parsePairs(
    '0.9, right, code\n0.8; wrong; Code\n"0.97","right","date"\n0.5, right\n0.4 wrong,\n0.3, wrong, a, b',
  );
  assert.deepEqual(skipped, [6]);
  assert.deepEqual(
    byKind(all).map(([kind, own]) => [kind, own.length]),
    [
      ['code', 2],
      ['date', 1],
    ],
  );
  assert.deepEqual(all[3], { confidence: 0.5, right: true });
  assert.deepEqual(byKind(parsePairs('0.5, right').pairs), []);
});
