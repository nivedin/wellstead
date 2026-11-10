/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, sameTimeOn, startOfDay } from '../lib/days';

import { openTestDb } from './test-db';
import { deleteWater, hasLoggedWater, listWater, logWater, restoreWater, waterByDay } from './water';

describe('water days', () => {
  const now = new Date(2026, 10, 10, 14, 30).getTime();
  const today = startOfDay(now);

  it('knows the first drink from every later one, deleted or not', async () => {
    const db = await openTestDb();
    assert.equal(await hasLoggedWater(db), false);
    const id = await logWater(db, 250, now);
    assert.equal(await hasLoggedWater(db), true);
    await deleteWater(db, id);
    assert.equal(await hasLoggedWater(db), true);
  });

  it('logs to a past day, which then lists and totals it', async () => {
    const db = await openTestDb();
    const friday = addDays(today, -4);
    await logWater(db, 250, now);
    await logWater(db, 500, sameTimeOn(friday, now));
    assert.deepEqual(
      (await listWater(db, friday)).map((w) => [w.ml, w.logged_at]),
      [[500, new Date(2026, 10, 6, 14, 30).getTime()]],
    );
    assert.deepEqual(
      (await listWater(db, today)).map((w) => w.ml),
      [250],
    );
    const week = await waterByDay(db, today);
    assert.deepEqual(
      week.map((d) => d.ml),
      [0, 0, 500, 0, 0, 0, 250],
    );
  });

  it('brings a deleted drink back', async () => {
    const db = await openTestDb();
    const id = await logWater(db, 250, now);
    await deleteWater(db, id);
    assert.deepEqual(await listWater(db, today), []);
    await restoreWater(db, id);
    assert.deepEqual(
      (await listWater(db, today)).map((w) => w.id),
      [id],
    );
  });
});
