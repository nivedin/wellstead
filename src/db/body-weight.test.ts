/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, sameTimeOn, startOfDay } from '../lib/days';

import { deleteBodyWeight, listBodyWeight, logBodyWeight, restoreBodyWeight } from './body-weight';
import { openTestDb } from './test-db';

describe('body weight days', () => {
  const now = new Date(2026, 10, 10, 7, 45).getTime();
  const today = startOfDay(now);

  it('logs to a past day, replacing only that day', async () => {
    const db = await openTestDb();
    const saturday = addDays(today, -3);
    await logBodyWeight(db, 80, now);
    const first = await logBodyWeight(db, 81, saturday + 6 * 3_600_000);
    const again = await logBodyWeight(db, 80.6, sameTimeOn(saturday, now));
    assert.equal(again, first);
    assert.deepEqual(
      (await listBodyWeight(db)).map((w) => [w.kg, startOfDay(w.logged_at)]),
      [
        [80, today],
        [80.6, saturday],
      ],
    );
  });

  it('brings a deleted weight back', async () => {
    const db = await openTestDb();
    const id = await logBodyWeight(db, 80, now);
    await deleteBodyWeight(db, id);
    assert.deepEqual(await listBodyWeight(db), []);
    await restoreBodyWeight(db, id);
    assert.deepEqual(
      (await listBodyWeight(db)).map((w) => w.kg),
      [80],
    );
  });
});
