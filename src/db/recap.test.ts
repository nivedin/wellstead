/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, startOfDay, startOfWeek } from '../lib/days';

import { findExerciseByName } from './exercises';
import { newId } from './id';
import { getLastBests, getWeekRecap, getWorkoutRecap } from './recap';
import { openTestDb } from './test-db';
import type { Db, SetTag } from './types';

const HOUR = 3_600_000;
const MONDAY = startOfWeek(startOfDay(Date.now()));
const NOW = addDays(MONDAY, 6) + 20 * HOUR;
const on = (weeksAgo: number, day = 0) => addDays(MONDAY, day - 7 * weeksAgo) + 10 * HOUR;

const BENCH = 'Bench Press (Barbell)';
const ROW = 'Bent-Over Row (Barbell)';
type S = { kg?: number; reps?: number; seconds?: number; tag?: SetTag };

async function workout(db: Db, at: number, exercises: Record<string, S[]>, name = 'Push'): Promise<string> {
  const id = newId();
  await db.runAsync(
    'INSERT INTO workout (id, name, started_at, ended_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    ...[id, name, at, at + HOUR, at, at],
  );
  for (const [i, [exercise, sets]] of Object.entries(exercises).entries()) {
    const entry = newId();
    const found = await findExerciseByName(db, exercise);
    assert.ok(found, exercise);
    await db.runAsync(
      `INSERT INTO workout_exercise (id, workout_id, exercise_id, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
      ...[entry, id, found.id, i, at, at],
    );
    for (const [j, set] of sets.entries()) {
      await db.runAsync(
        `INSERT INTO workout_set (id, workout_exercise_id, position, tag, weight_kg, reps, seconds, completed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ...[newId(), entry, j, set.tag ?? 'normal', set.kg ?? null, set.reps ?? null, set.seconds ?? null, at, at, at],
      );
    }
  }
  return id;
}

describe('getWorkoutRecap', () => {
  it('compares each exercise with its last time, in whichever workout that was', async () => {
    const db = await openTestDb();
    const bench = (await findExerciseByName(db, BENCH))!.id;
    const row = (await findExerciseByName(db, ROW))!.id;
    await workout(db, on(3), { [BENCH]: [{ kg: 90, reps: 8 }] });
    await workout(db, on(2), { [BENCH]: [{ kg: 60, reps: 8 }, { kg: 77.5, reps: 8 }, { kg: 100, reps: 5, tag: 'warmup' }] }, 'Full Body');
    const id = await workout(db, on(1), { [BENCH]: [{ kg: 80, reps: 8 }], [ROW]: [{ kg: 60, reps: 8 }] });
    // A later one is not last time.
    await workout(db, on(0), { [BENCH]: [{ kg: 85, reps: 8 }] });
    const { before } = await getWorkoutRecap(db, id);
    assert.deepEqual(before[bench], { weight_kg: 77.5, reps: 8, seconds: null });
    assert.equal(before[row], null);
  });

  it('gives the last eight of the same workout, oldest first', async () => {
    const db = await openTestDb();
    for (let week = 10; week > 0; week--) await workout(db, on(week), { [BENCH]: [{ kg: 100 - week, reps: 10 }] });
    await workout(db, on(1, 1), { [BENCH]: [{ kg: 20, reps: 10 }] }, 'Pull');
    const id = await workout(db, on(0), { [BENCH]: [{ kg: 100, reps: 10 }, { kg: 40, reps: 10, tag: 'warmup' }] });
    const { trend, measure } = await getWorkoutRecap(db, id);
    assert.equal(measure, 'volume');
    assert.deepEqual(
      trend.map((t) => t.value),
      [930, 940, 950, 960, 970, 980, 990, 1000],
    );
  });

  it('measures work without weights in reps, or in time', async () => {
    const db = await openTestDb();
    const reps = await workout(db, on(1), { 'Push-Up': [{ reps: 20 }, { reps: 15 }] }, 'Home');
    const time = await workout(db, on(0), { Plank: [{ seconds: 60 }] }, 'Core');
    const empty = await workout(db, on(0, 1), {}, 'Empty');
    assert.deepEqual((({ measure, trend }) => [measure, trend[0].value])(await getWorkoutRecap(db, reps)), ['reps', 35]);
    assert.deepEqual((({ measure, trend }) => [measure, trend[0].value])(await getWorkoutRecap(db, time)), ['seconds', 60]);
    assert.deepEqual((await getWorkoutRecap(db, empty)).trend, []);
  });
});

describe('getWeekRecap', () => {
  it('sums the week, counts an exercise’s bests once, and compares with the week before', async () => {
    const db = await openTestDb();
    await workout(db, on(3), { [BENCH]: [{ kg: 70, reps: 8 }] });
    await workout(db, on(2), { [BENCH]: [{ kg: 75, reps: 8 }] });
    await workout(db, on(1, 0), { [BENCH]: [{ kg: 77.5, reps: 8 }] });
    await workout(db, on(1, 2), { [BENCH]: [{ kg: 80, reps: 8 }] });
    await workout(db, on(0), { [BENCH]: [{ kg: 90, reps: 8 }] });
    const week = await getWeekRecap(db, addDays(MONDAY, -7), NOW);
    assert.equal(week.workouts, 2);
    assert.equal(week.seconds, 7200);
    assert.equal(week.streak, 3);
    assert.equal(week.records.length, 1);
    assert.equal(week.records[0].set.weight_kg, 80);
    assert.equal(week.records[0].before.weight_kg, 75);
    assert.deepEqual(week.before, { workouts: 1, seconds: 3600, bests: 1 });
  });

  it('has nothing to compare with after a week off', async () => {
    const db = await openTestDb();
    await workout(db, on(0), { [BENCH]: [{ kg: 70, reps: 8 }] });
    assert.equal((await getWeekRecap(db, MONDAY, NOW)).before, null);
  });
});

describe('getLastBests', () => {
  it('is the first day the best set was done, up to a time', async () => {
    const db = await openTestDb();
    const { id } = (await findExerciseByName(db, ROW))!;
    for (const [week, kg] of [[5, 50], [4, 60], [3, 60], [2, 55], [0, 70]]) await workout(db, on(week), { [ROW]: [{ kg, reps: 8 }] });
    const [best] = await getLastBests(db, [id], MONDAY);
    assert.equal(best.set.weight_kg, 60);
    assert.equal(best.at, on(4));
  });
});
