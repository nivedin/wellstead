/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { openTestDb } from './test-db';
import { addExercisesToWorkout, addSet, addWarmupSets, getWorkoutDetail, startWorkout, updateSet } from './workouts';

describe('warm-up sets', () => {
  it('go in before the sets already there, in order', async () => {
    const db = await openTestDb();
    const workoutId = await startWorkout(db);
    await addExercisesToWorkout(db, workoutId, ['bench-press-barbell']);
    const entry = (await getWorkoutDetail(db, workoutId))!.exercises[0];
    for (const set of entry.sets) await updateSet(db, set.id, { weight_kg: 100, reps: 5 });
    const second = await addSet(db, entry.id);

    await addWarmupSets(db, entry.id, [
      { weight_kg: 50, reps: 8 },
      { weight_kg: 70, reps: 5 },
    ]);

    const sets = (await getWorkoutDetail(db, workoutId))!.exercises[0].sets;
    assert.deepEqual(
      sets.map((s) => [s.tag, s.weight_kg, s.reps, s.completed_at]),
      [
        ['warmup', 50, 8, null],
        ['warmup', 70, 5, null],
        ...entry.sets.map(() => ['normal', 100, 5, null]),
        ['normal', 100, 5, null],
      ],
    );
    assert.equal(sets.at(-1)!.id, second);
    assert.deepEqual(
      sets.map((s) => s.position),
      sets.map((_, i) => i),
    );
  });

  it('does nothing with none to add', async () => {
    const db = await openTestDb();
    const workoutId = await startWorkout(db);
    await addExercisesToWorkout(db, workoutId, ['bench-press-barbell']);
    const before = (await getWorkoutDetail(db, workoutId))!.exercises[0];
    await addWarmupSets(db, before.id, []);
    assert.deepEqual((await getWorkoutDetail(db, workoutId))!.exercises[0], before);
  });
});
