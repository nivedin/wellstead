import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

import { clear, closeIfEmpty, hasContent, isClosed, reopen, rowCount, schema, sync, tableCounts, type Sql } from './store';

/** A store in memory, counting the rows its writes change. */
function openStore(): Sql & { changes: number } {
  const raw = new DatabaseSync(':memory:');
  raw.exec(schema);
  const store = {
    changes: 0,
    all: <T>(query: string, ...params: (string | number | null)[]) =>
      raw
        .prepare(query)
        .all(...params)
        .map((r) => ({ ...r }) as T),
    run: (query: string, ...params: (string | number | null)[]) => {
      store.changes += Number(raw.prepare(query).run(...params).changes);
    },
  };
  return store;
}

const put = (sql: Sql, tbl: string, data: Record<string, unknown>, id = 'r1') =>
  sync(sql, { cursor: 0, changes: [{ tbl, id, updated_at: 1, data: { id, ...data } }], epoch: null });

test('an empty account, or one with only settings and edited library exercises, has no content', () => {
  const sql = openStore();
  assert.equal(hasContent(sql), false);
  put(sql, 'setting', { value: 'kg' }, 'unit');
  put(sql, 'exercise', { is_custom: 0, name: 'Bench Press' }, 'bench');
  assert.equal(hasContent(sql), false);
});

for (const [tbl, data] of [
  ['workout', {}],
  ['template', {}],
  ['body_weight', { kg: 80 }],
  ['water', { ml: 250 }],
  ['template_folder', { name: 'Push' }],
  ['schedule', { weekday: 1 }],
  ['exercise', { is_custom: 1, name: 'Mine' }],
  ['exercise', { is_custom: true, name: 'Mine' }],
] as const) {
  test(`a live ${tbl} row ${JSON.stringify(data)} is content; a deleted one isn't`, () => {
    const live = openStore();
    put(live, tbl, data);
    assert.equal(hasContent(live), true);

    const deleted = openStore();
    put(deleted, tbl, { ...data, deleted_at: 5 });
    assert.equal(hasContent(deleted), false);
  });
}

test('an account closes only while it has no content, and opens again', () => {
  const sql = openStore();
  assert.equal(isClosed(sql), false);
  assert.equal(closeIfEmpty(sql, 1), true);
  assert.equal(isClosed(sql), true);
  // Closing twice leaves one marker.
  closeIfEmpty(sql, 2);
  assert.equal(sql.all('SELECT * FROM closed').length, 1);
  reopen(sql);
  assert.equal(isClosed(sql), false);

  put(sql, 'workout', {});
  assert.equal(closeIfEmpty(sql, 3), false);
  assert.equal(isClosed(sql), false);
});

const water = (id: string, updated_at: number, ml = 250) => ({ tbl: 'water', id, updated_at, data: { id, ml } });
const numbers = (sql: Sql) => sql.all<{ id: string; seq: number }>('SELECT id, seq FROM row ORDER BY seq');
const counter = (sql: Sql) => sql.all<{ seq: number }>('SELECT seq FROM counter')[0].seq;

test('rows are numbered in the order they are written, and the counter ends at the last', () => {
  const sql = openStore();
  const first = sync(sql, { cursor: 0, changes: [water('a', 1), water('b', 1), water('c', 1)], epoch: null });
  assert.deepEqual(numbers(sql), [
    { id: 'a', seq: 1 },
    { id: 'b', seq: 2 },
    { id: 'c', seq: 3 },
  ]);
  assert.equal(counter(sql), 3);
  // The phone that wrote them isn't sent them back, and is past them.
  assert.deepEqual(first.changes, []);
  assert.equal(first.cursor, 3);

  // Nothing newer: nothing numbered, and the counter stays.
  sync(sql, { cursor: 3, changes: [water('a', 1, 500), water('b', 0, 500)], epoch: null });
  assert.equal(counter(sql), 3);

  // A newer copy takes the next number, and the same row twice in a sync takes two.
  const second = sync(sql, { cursor: 3, changes: [water('b', 2), water('d', 1), water('b', 3)], epoch: null });
  assert.deepEqual(numbers(sql), [
    { id: 'a', seq: 1 },
    { id: 'c', seq: 3 },
    { id: 'd', seq: 5 },
    { id: 'b', seq: 6 },
  ]);
  assert.equal(counter(sql), 6);
  assert.equal(second.cursor, 6);

  // Another phone gets them all, in that order, a page at a time.
  const other = sync(sql, { cursor: 0, changes: [], epoch: null });
  assert.deepEqual(
    other.changes.map((r) => r.id),
    ['a', 'c', 'd', 'b'],
  );
  assert.equal(other.cursor, 6);
});

test('a sync writes each row it keeps and the counter once, and nothing when it keeps none', () => {
  const sql = openStore();
  sync(sql, { cursor: 0, changes: [water('a', 1), water('b', 1), water('c', 1)], epoch: null });
  assert.equal(sql.changes, 4);

  sql.changes = 0;
  sync(sql, { cursor: 3, changes: [], epoch: null });
  sync(sql, { cursor: 3, changes: [water('a', 1, 500), water('b', 0, 500)], epoch: null });
  assert.equal(sql.changes, 0);
});

test('a sync that stops part way outside a transaction leaves no number to be given twice', () => {
  const sql = openStore();
  sync(sql, { cursor: 0, changes: [water('a', 1)], epoch: null });
  // A row that can't be written as JSON stops the sync after 'b' is stored and before the counter is.
  const circular: Record<string, unknown> = { id: 'c' };
  circular.self = circular;
  const stopped = [water('b', 1), { tbl: 'water', id: 'c', updated_at: 1, data: circular }];
  assert.throws(() => sync(sql, { cursor: 1, changes: stopped, epoch: null }));

  const after = sync(sql, { cursor: 1, changes: [water('d', 1)], epoch: null });
  assert.deepEqual(numbers(sql), [
    { id: 'a', seq: 1 },
    { id: 'b', seq: 2 },
    { id: 'd', seq: 3 },
  ]);
  assert.equal(counter(sql), 3);
  assert.equal(after.cursor, 3);
  assert.deepEqual(
    sync(sql, { cursor: 0, changes: [], epoch: null }).changes.map((r) => r.id),
    ['a', 'b', 'd'],
  );
});

test('numbers go on past every number given, after a clear too', () => {
  const sql = openStore();
  sync(sql, { cursor: 0, changes: Array.from({ length: 10 }, (_, i) => water(`w${i}`, 1)), epoch: null });
  clear(sql);
  sync(sql, { cursor: 0, changes: [water('a', 1), water('b', 1)], epoch: 1 });
  assert.deepEqual(numbers(sql), [
    { id: 'a', seq: 11 },
    { id: 'b', seq: 12 },
  ]);
  assert.equal(counter(sql), 12);

  // A sync that stopped outside a transaction left 'x' numbered past the counter; the clear keeps its number.
  const circular: Record<string, unknown> = { id: 'boom' };
  circular.self = circular;
  assert.throws(() =>
    sync(sql, {
      cursor: 12,
      changes: [water('x', 1), { tbl: 'water', id: 'boom', updated_at: 1, data: circular }],
      epoch: 1,
    }),
  );
  clear(sql);
  sync(sql, { cursor: 0, changes: [water('c', 1)], epoch: 2 });
  assert.deepEqual(numbers(sql), [{ id: 'c', seq: 14 }]);
});

test('a new phone gets every row once, a page at a time', () => {
  const sql = openStore();
  const rows = Array.from({ length: 1001 }, (_, i) => water(`w${i}`, 1));
  for (let i = 0; i < rows.length; i += 500) sync(sql, { cursor: 0, changes: rows.slice(i, i + 500), epoch: null });

  const first = sync(sql, { cursor: 0, changes: [], epoch: null });
  assert.equal(first.changes.length, 1000);
  assert.equal(first.more, true);
  assert.equal(first.cursor, 1000);
  const second = sync(sql, { cursor: first.cursor, changes: [], epoch: null });
  assert.equal(second.more, false);
  assert.equal(second.cursor, 1001);
  const got = [...first.changes, ...second.changes].map((r) => r.id);
  assert.deepEqual(
    got,
    rows.map((r) => r.id),
  );
});

test('counts every row stored, deleted ones too', () => {
  const sql = openStore();
  sync(sql, { cursor: 0, changes: [water('a', 1), water('b', 1)], epoch: null });
  sync(sql, {
    cursor: 2,
    changes: [{ tbl: 'water', id: 'b', updated_at: 2, data: { id: 'b', ml: 250, deleted_at: 2 } }],
    epoch: null,
  });
  assert.equal(rowCount(sql), 2);
  assert.deepEqual(tableCounts(sql), { water: 1 });
});
