import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

import { closeIfEmpty, hasContent, isClosed, reopen, schema, sync, type Sql } from './store';

function openStore(): Sql {
  const raw = new DatabaseSync(':memory:');
  raw.exec(schema);
  return {
    all: <T>(query: string, ...params: (string | number | null)[]) =>
      raw
        .prepare(query)
        .all(...params)
        .map((r) => ({ ...r }) as T),
    run: (query, ...params) => {
      raw.prepare(query).run(...params);
    },
  };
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
