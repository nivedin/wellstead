import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { listExercises } from './exercises';
import { newId } from './id';
import { listLifts } from './lifts';
import { openTestDb } from './test-db';
import type { Db } from './types';
import { applyWatchWorkout } from './watch';

const day = 86_400_000;
const now = Date.now();
const since = now - 28 * day;
const recentSince = now - 7 * day;

type Set = [kg: number, reps: number, tag?: 'warmup'];

/** A finished workout `daysAgo`, with its exercises in order. */
async function trained(db: Db, daysAgo: number, exercises: [name: string, sets: Set[]][]) {
  const library = await listExercises(db);
  const at = now - daysAgo * day;
  await applyWatchWorkout(db, {
    id: newId(),
    template_id: null,
    name: 'Workout',
    started_at: at,
    ended_at: at + 3_600_000,
    rest_ends_at: null,
    rest_seconds: null,
    updated_at: at + 3_600_000,
    exercises: exercises.map(([name, sets]) => {
      const exercise = library.find((e) => e.name === name)!;
      return {
        id: newId(),
        exercise_id: exercise.id,
        name: exercise.name,
        kind: exercise.kind,
        superset_id: null,
        rest_seconds: 90,
        step: 2.5,
        target: null,
        sets: sets.map(([kg, reps, tag], i) => ({
          id: newId(),
          tag: tag ?? 'normal',
          weight_kg: kg,
          reps,
          seconds: null,
          completed_at: at + i,
          updated_at: at + i,
          previous: null,
        })),
      };
    }),
  });
}

const names = async (db: Db) => (await listLifts(db, since, recentSince)).map((l) => l.name);

describe('listLifts', () => {
  it('follows weighted lifts done in two workouts or more in the weeks shown', async () => {
    const db = await openTestDb();
    await trained(db, 40, [['Deadlift (Barbell)', [[120, 5]]]]);
    await trained(db, 20, [['Squat (Barbell)', [[100, 5]]], ['Pull-Up', [[0, 10]]]]);
    await trained(db, 13, [['Squat (Barbell)', [[100, 5]]], ['Pull-Up', [[0, 10]]], ['Bench Press (Barbell)', [[80, 5]]]]);
    await trained(db, 3, [['Deadlift (Barbell)', [[125, 5]]]]);

    assert.deepEqual(await names(db), ['Squat (Barbell)']);
  });

  it('puts the lifts done earliest in a workout first, then the most done, and keeps four', async () => {
    const db = await openTestDb();
    const legs: [string, Set[]][] = [
      ['Squat (Barbell)', [[100, 5]]],
      ['Bench Press (Barbell)', [[80, 5]]],
      ['Leg Press (Machine)', [[150, 10]]],
    ];
    const pull: [string, Set[]][] = [
      ['Deadlift (Barbell)', [[120, 5]]],
      ['Lat Pulldown (Cable)', [[60, 10]]],
    ];
    await trained(db, 20, legs);
    await trained(db, 13, legs);
    await trained(db, 6, pull);
    await trained(db, 4, pull);
    await trained(db, 2, pull);

    assert.deepEqual(await names(db), [
      'Deadlift (Barbell)',
      'Squat (Barbell)',
      'Lat Pulldown (Cable)',
      'Bench Press (Barbell)',
    ]);
  });

  it("gives each workout's best set by estimated 1RM, oldest first, leaving out warm-ups", async () => {
    const db = await openTestDb();
    await trained(db, 14, [['Squat (Barbell)', [[140, 3, 'warmup'], [100, 5], [100, 8], [105, 3]]]]);
    await trained(db, 10, [['Squat (Barbell)', [[120, 1]]]]);

    const [squat] = await listLifts(db, since, recentSince);
    assert.equal(squat.muscle, 'quads');
    assert.deepEqual(
      squat.sessions.map((s) => Math.round(s.e1rm * 10) / 10),
      [126.7, 120],
    );
    assert.deepEqual(squat.sessions.map((s) => [s.weight_kg, s.reps]), [[100, 8], [120, 1]]);
    assert.ok(squat.sessions[0].at < squat.sessions[1].at);
  });

  it('takes the best of an exercise done twice in a workout, by where it first came', async () => {
    const db = await openTestDb();
    for (const daysAgo of [9, 2])
      await trained(db, daysAgo, [
        ['Bench Press (Barbell)', [[60, 5]]],
        ['Squat (Barbell)', [[100, 5]]],
        ['Bench Press (Barbell)', [[80, 5], [80, 5]]],
      ]);

    const lifts = await listLifts(db, since, recentSince);
    assert.deepEqual(lifts.map((l) => [l.name, l.sessions.length, l.sessions[0].weight_kg]), [
      ['Bench Press (Barbell)', 2, 80],
      ['Squat (Barbell)', 2, 100],
    ]);
  });

  it('says which unit a lift has of its own', async () => {
    const db = await openTestDb();
    await trained(db, 9, [['Squat (Barbell)', [[100, 5]]], ['Leg Press (Machine)', [[150, 10]]]]);
    await trained(db, 2, [['Squat (Barbell)', [[100, 5]]], ['Leg Press (Machine)', [[150, 10]]]]);
    await db.runAsync("UPDATE exercise SET unit = 'lb' WHERE name = 'Leg Press (Machine)'");
    assert.deepEqual((await listLifts(db, since, recentSince)).map((l) => l.unit), [null, 'lb']);
  });

  it('marks a new best only when the last week beat every set before it', async () => {
    const db = await openTestDb();
    // A record from before the weeks shown still counts.
    await trained(db, 60, [['Squat (Barbell)', [[140, 1]]]]);
    await trained(db, 20, [['Squat (Barbell)', [[100, 5]]], ['Bench Press (Barbell)', [[80, 5]]]]);
    await trained(db, 3, [['Squat (Barbell)', [[130, 1]]], ['Bench Press (Barbell)', [[85, 5]]]]);
    // Done for the first time this week: nothing to beat.
    await trained(db, 5, [['Deadlift (Barbell)', [[100, 5]]]]);
    await trained(db, 2, [['Deadlift (Barbell)', [[110, 5]]]]);

    const lifts = await listLifts(db, since, recentSince);
    assert.deepEqual(
      Object.fromEntries(lifts.map((l) => [l.name, l.newBest])),
      { 'Squat (Barbell)': false, 'Bench Press (Barbell)': true, 'Deadlift (Barbell)': false },
    );
  });

  it('has none before two workouts', async () => {
    const db = await openTestDb();
    assert.deepEqual(await listLifts(db, since, recentSince), []);
    await trained(db, 3, [['Squat (Barbell)', [[100, 5]]]]);
    assert.deepEqual(await listLifts(db, since, recentSince), []);
  });
});
