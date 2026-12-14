/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { openTestDb } from './test-db';
import {
  addExercisesToWorkout,
  addSet,
  completeSet,
  getWorkoutDetail,
  logSpokenSet,
  startRest,
  startWorkout,
  unlogSpokenSet,
  updateSet,
} from './workouts';

const none = { weight_kg: null, reps: null, seconds: null };

async function benchWorkout() {
  const db = await openTestDb();
  const workoutId = await startWorkout(db);
  await addExercisesToWorkout(db, workoutId, ['bench-press-barbell']);
  const detail = (await getWorkoutDetail(db, workoutId))!;
  await addSet(db, detail.exercises[0].id);
  const sets = (await getWorkoutDetail(db, workoutId))!.exercises[0].sets;
  return { db, workoutId, sets };
}

const read = async (db: Awaited<ReturnType<typeof openTestDb>>, workoutId: string) =>
  (await getWorkoutDetail(db, workoutId))!;

describe('logSpokenSet', () => {
  it('fills the set, checks it and starts the rest; taking it back undoes all three', async () => {
    const { db, workoutId, sets } = await benchWorkout();
    await updateSet(db, sets[0].id, { weight_kg: 80, reps: 6 });

    const log = await logSpokenSet(db, {
      workoutId,
      setId: sets[0].id,
      values: { weight_kg: 85, reps: 8 },
      fill: none,
      kind: 'weight_reps',
      restSeconds: 90,
    });
    let workout = await read(db, workoutId);
    let set = workout.exercises[0].sets[0];
    assert.equal(set.weight_kg, 85);
    assert.equal(set.reps, 8);
    assert.ok(set.completed_at != null);
    assert.equal(log.checked, true);
    assert.equal(workout.rest_seconds, 90);
    assert.equal(workout.rest_ends_at, log.restEndsAt);

    await unlogSpokenSet(db, log);
    workout = await read(db, workoutId);
    set = workout.exercises[0].sets[0];
    assert.deepEqual([set.weight_kg, set.reps, set.completed_at], [80, 6, null]);
    assert.equal(workout.rest_ends_at, null);
  });

  it('takes the reps from last time when only a weight is said, and leaves a set it can’t check open', async () => {
    const { db, workoutId, sets } = await benchWorkout();
    const filled = await logSpokenSet(db, {
      workoutId,
      setId: sets[0].id,
      values: { weight_kg: 70 },
      fill: { weight_kg: 60, reps: 10, seconds: null },
      kind: 'weight_reps',
      restSeconds: 0,
    });
    assert.equal(filled.checked, true);
    assert.equal(filled.restEndsAt, null);
    const first = (await read(db, workoutId)).exercises[0].sets[0];
    assert.deepEqual([first.weight_kg, first.reps], [70, 10]);

    const open = await logSpokenSet(db, {
      workoutId,
      setId: sets[1].id,
      values: { weight_kg: 70 },
      fill: none,
      kind: 'weight_reps',
      restSeconds: 90,
    });
    assert.equal(open.checked, false);
    const second = (await read(db, workoutId)).exercises[0].sets[1];
    assert.deepEqual([second.weight_kg, second.completed_at], [70, null]);
  });

  it('puts back a rest that was running before, if it still would be', async () => {
    const { db, workoutId, sets } = await benchWorkout();
    await updateSet(db, sets[0].id, { weight_kg: 80, reps: 8 });
    await completeSet(db, sets[0].id);
    const earlier = await startRest(db, workoutId, 600);

    const log = await logSpokenSet(db, {
      workoutId,
      setId: sets[1].id,
      values: { weight_kg: 80, reps: 8 },
      fill: none,
      kind: 'weight_reps',
      restSeconds: 90,
    });
    await unlogSpokenSet(db, log);
    const workout = await read(db, workoutId);
    assert.equal(workout.rest_ends_at, earlier);
    assert.equal(workout.rest_seconds, 600);
  });
});
