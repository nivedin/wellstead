import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sortRows } from './sort';

type Row = { name: string; n: number | null };
const rows: Row[] = [
  { name: 'ben', n: 2 },
  { name: 'Ann', n: null },
  { name: 'cara', n: 10 },
  { name: 'dev', n: 2 },
];
const keys = { name: (r: Row) => r.name, n: (r: Row) => r.n };

test('sorts numbers by size either way, missing values last, ties in the order they came', () => {
  assert.deepEqual(
    sortRows(rows, keys, { key: 'n', desc: true }).map((r) => r.name),
    ['cara', 'ben', 'dev', 'Ann'],
  );
  assert.deepEqual(
    sortRows(rows, keys, { key: 'n', desc: false }).map((r) => r.name),
    ['ben', 'dev', 'cara', 'Ann'],
  );
});

test('sorts text alphabetically whatever its case', () => {
  assert.deepEqual(
    sortRows(rows, keys, { key: 'name', desc: false }).map((r) => r.name),
    ['Ann', 'ben', 'cara', 'dev'],
  );
  assert.deepEqual(
    sortRows(rows, keys, { key: 'name', desc: true }).map((r) => r.name),
    ['dev', 'cara', 'ben', 'Ann'],
  );
});
