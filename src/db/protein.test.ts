/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, startOfDay } from '../lib/days';

import { deleteProtein, lastProtein, listProtein, logProtein, proteinByDay, proteinOn, reachProtein } from './protein';
import { updateSetting } from './settings';
import { openTestDb } from './test-db';

describe('protein days', () => {
  const now = new Date(2026, 11, 26, 14, 30).getTime();
  const today = startOfDay(now);

  it('adds up what was had, and takes it back', async () => {
    const db = await openTestDb();
    await logProtein(db, 30, now);
    const id = await logProtein(db, 45, now + 1000);
    assert.equal(await proteinOn(db, today), 75);
    assert.deepEqual(
      (await listProtein(db, today)).map((p) => p.grams),
      [45, 30],
    );
    await deleteProtein(db, id);
    assert.equal(await proteinOn(db, today), 30);
    assert.deepEqual(
      (await proteinByDay(db, today, 3)).map((d) => d.grams),
      [0, 0, 30],
    );
  });

  it('logs what’s left once a day’s goal was reached, on that day, and only when something is', async () => {
    const db = await openTestDb();
    await updateSetting(db, 'protein_goal', 140);
    await logProtein(db, 85, now);
    // Answered after midnight, it's still about the day before.
    const later = addDays(today, 1) + 20 * 60_000;
    assert.notEqual(await reachProtein(db, today, later), null);
    assert.equal(await proteinOn(db, today), 140);
    assert.equal(await proteinOn(db, addDays(today, 1)), 0);
    assert.equal(await reachProtein(db, today, later), null);
    assert.equal(await proteinOn(db, today), 140);
  });

  it('goes on with the last amount logged, not with what was left of a goal', async () => {
    const db = await openTestDb();
    await updateSetting(db, 'protein_goal', 140);
    assert.equal(await lastProtein(db), null);
    await logProtein(db, 35, now);
    await reachProtein(db, today, now + 1000);
    assert.equal(await lastProtein(db), 35);
  });
});
