/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { HeartSample } from '../lib/heart';
import type { Profile } from '../lib/sync-protocol';
import { WATCH_VERSION, type WatchHeart } from '../lib/watch-sync';
import { applyWatchHeart, dropOrphanHearts, getWorkoutHeart } from './heart';
import { startHealthWrite } from './health-write';
import { countUnsent, startAccount, syncedTables } from './sync';
import { openTestDb } from './test-db';
import type { Db } from './types';
import { deleteWorkout, finishWorkout, startWorkout, updateWorkout } from './workouts';

const profile: Profile = { email: 'sam@example.com', name: 'Sam Lee', given_name: 'Sam', photo: null };
const START = Date.UTC(2026, 10, 17, 18);
const END = START + 50 * 60_000;

/** A workout finished at `END`, begun at `START`. */
async function finished(db: Db) {
  const id = await startWorkout(db);
  await finishWorkout(db, id);
  await updateWorkout(db, id, { started_at: START, ended_at: END });
  return id;
}

/** A reading every 5 s from `from`, `count` of them. */
const readings = (from: number, count: number, bpm = 120): HeartSample[] =>
  Array.from({ length: count }, (_, i) => [from + i * 5000, bpm + (i % 7)]);

const heart = (workout_id: string, samples: HeartSample[]): WatchHeart => ({ v: WATCH_VERSION, workout_id, samples });

const stored = async (db: Db) =>
  (await db.getAllAsync<{ workout_id: string }>('SELECT workout_id FROM workout_heart')).map((r) => r.workout_id);

describe('heart rate from the watch', () => {
  it('stores it once the workout is finished here, and a repeat changes nothing', async () => {
    const db = await openTestDb();
    const id = await finished(db);
    assert.equal(await applyWatchHeart(db, heart(id, readings(START, 10)), END), true);
    assert.equal(await applyWatchHeart(db, heart(id, readings(START, 20, 150)), END), true);
    const samples = await getWorkoutHeart(db, { id, started_at: START, ended_at: END });
    assert.equal(samples?.length, 10);
    assert.equal(samples?.[0][1], 120);
  });

  it('waits for a workout still running, or not here yet', async () => {
    const db = await openTestDb();
    const running = await startWorkout(db);
    assert.equal(await applyWatchHeart(db, heart(running, readings(START, 10)), END), false);
    assert.equal(await applyWatchHeart(db, heart('not-here', readings(START, 10)), END), false);
    assert.deepEqual(await stored(db), []);
  });

  it('forgets one for a workout that never came, 30 days on', async () => {
    const db = await openTestDb();
    const later = END + 31 * 24 * 3_600_000;
    assert.equal(await applyWatchHeart(db, heart('not-here', readings(START, 10)), later), true);
  });

  it('drops one for a deleted workout, and one with too little to draw', async () => {
    const db = await openTestDb();
    const gone = await finished(db);
    await deleteWorkout(db, gone);
    assert.equal(await applyWatchHeart(db, heart(gone, readings(START, 10)), END), true);
    const id = await finished(db);
    assert.equal(await applyWatchHeart(db, heart(id, [[START, 120]]), END), true);
    assert.deepEqual(await stored(db), []);
  });

  it('keeps only real readings, in order', async () => {
    const db = await openTestDb();
    const id = await finished(db);
    const samples = [
      [START + 10_000, 130],
      [START, 0],
      [START + 5000, 400],
      [START + 15_000, 128.6],
      [START + 15_000, 140],
      [START + 20_000, Number.NaN],
    ] as HeartSample[];
    await applyWatchHeart(db, heart(id, samples), END);
    assert.deepEqual(await getWorkoutHeart(db, { id, started_at: START, ended_at: END }), [
      [START + 10_000, 130],
      [START + 15_000, 129],
    ]);
  });

  it('shows what falls within the workout’s times as they are now', async () => {
    const db = await openTestDb();
    const id = await finished(db);
    await applyWatchHeart(db, heart(id, readings(START - 60_000, 30)), END);
    const read = async () =>
      getWorkoutHeart(
        db,
        (await db.getFirstAsync<{ id: string; started_at: number; ended_at: number }>(
          'SELECT id, started_at, ended_at FROM workout WHERE id = ?',
          id,
        ))!,
      );
    assert.equal((await read())?.length, 18);
    // Corrected to start a minute earlier, the readings before come back.
    await updateWorkout(db, id, { started_at: START - 60_000 });
    assert.equal((await read())?.length, 30);
    // And with none inside the times, there's nothing.
    await updateWorkout(db, id, { started_at: END, ended_at: END + 1000 });
    assert.equal(await read(), null);
  });

  it('goes when its workout is deleted', async () => {
    const db = await openTestDb();
    const id = await finished(db);
    await applyWatchHeart(db, heart(id, readings(START, 10)), END);
    await deleteWorkout(db, id);
    assert.deepEqual(await stored(db), []);
  });

  it('lines the workout up for Health only while saving is on', async () => {
    const db = await openTestDb();
    const off = await finished(db);
    await applyWatchHeart(db, heart(off, readings(START, 10)), END);
    assert.equal((await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM health_change'))!.n, 0);

    await startHealthWrite(db, END);
    await db.runAsync('DELETE FROM health_change WHERE id > 0');
    const on = await finished(db);
    await db.runAsync('DELETE FROM health_change WHERE id > 0');
    await applyWatchHeart(db, heart(on, readings(START, 10)), END);
    const queued = await db.getAllAsync<{ tbl: string; row_id: string }>('SELECT tbl, row_id FROM health_change');
    assert.deepEqual(queued, [{ tbl: 'workout', row_id: on }]);
  });

  it('drops what has no workout left, and keeps the rest', async () => {
    const db = await openTestDb();
    const id = await finished(db);
    await applyWatchHeart(db, heart(id, readings(START, 10)), END);
    await db.runAsync(
      'INSERT INTO workout_heart (workout_id, samples, created_at) VALUES (?, ?, 1)',
      'gone',
      JSON.stringify(readings(START, 10)),
    );
    await dropOrphanHearts(db);
    assert.deepEqual(await stored(db), [id]);
  });
});

describe('heart rate never syncs', () => {
  it('records no change to send, has no place in a sync, and no trigger that would', async () => {
    const db = await openTestDb();
    const id = await finished(db);
    await startAccount(db, profile, { sendAll: false });
    const before = await countUnsent(db);
    await applyWatchHeart(db, heart(id, readings(START, 10)), END);
    assert.equal(await countUnsent(db), before);
    assert.equal(syncedTables.has('workout_heart'), false);
    const triggers = await db.getAllAsync<{ sql: string }>(
      "SELECT sql FROM sqlite_master WHERE type = 'trigger' AND (tbl_name = 'workout_heart' OR sql LIKE '%workout_heart%')",
    );
    assert.ok(triggers.length > 0);
    for (const { sql } of triggers) assert.ok(!sql.includes('sync_change'), sql);
  });

  it('has no trigger on a workout deleted outright, which signing in does to every one', async () => {
    const db = await openTestDb();
    const triggers = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'workout' AND sql LIKE '%AFTER DELETE%'",
    );
    assert.deepEqual(triggers, []);
  });
});
