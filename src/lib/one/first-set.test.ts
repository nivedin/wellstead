/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { openTestDb } from '../../db/test-db';
import { addExercisesToWorkout, addWarmupSets, completeSet, finishWorkout, getPreviousSets, getWorkoutDetail, startWorkout, updateSet } from '../../db/workouts';

import { firstSet } from './first-set';

const kilos = (sets: { weight_kg: number; reps: number }[]) => sets.map((s) => `${s.weight_kg}x${s.reps}`);

describe('what a workout starts with', () => {
  it('is nothing for an empty one', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    assert.equal(firstSet((await getWorkoutDetail(db, id))!, new Map(), 'kg', 'one'), null);
  });

  it('is the bar to warm up with while its weight isn’t known', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['bench-press-barbell']);
    const workout = (await getWorkoutDetail(db, id))!;
    const none = firstSet(workout, new Map(), 'kg', 'one')!;
    assert.equal(none.text, null);
    assert.deepEqual(kilos(none.warmups), ['20x10']);

    await updateSet(db, workout.exercises[0].sets[0].id, { reps: 10 });
    const first = firstSet((await getWorkoutDetail(db, id))!, new Map(), 'kg', 'one')!;
    assert.equal(first.text, '10 reps');
    assert.deepEqual(first.face, { figures: '0', word: 'kg', known: false });
    const inTable = firstSet((await getWorkoutDetail(db, id))!, new Map(), 'kg', 'table')!;
    assert.deepEqual(inTable.face, { figures: '10', word: 'reps', known: true });
  });

  it('takes last time’s weight, and leads up to it', async () => {
    const db = await openTestDb();
    const before = await startWorkout(db);
    await addExercisesToWorkout(db, before, ['bench-press-barbell']);
    const set = (await getWorkoutDetail(db, before))!.exercises[0].sets[0];
    await updateSet(db, set.id, { weight_kg: 80, reps: 8 });
    await completeSet(db, set.id);
    await finishWorkout(db, before);

    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['bench-press-barbell']);
    const workout = (await getWorkoutDetail(db, id))!;
    const previous = new Map([['bench-press-barbell', await getPreviousSets(db, 'bench-press-barbell', id)]]);
    const first = firstSet(workout, previous, 'kg', 'one')!;
    assert.equal(first.text, '80 kg × 8');
    assert.equal(first.face.figures, '80');
    assert.deepEqual(kilos(first.warmups), ['40x8', '55x5', '67.5x3']);

    // Once they're in, the first of them is what comes first, and there are no more to add.
    await addWarmupSets(db, workout.exercises[0].id, first.warmups);
    const warm = firstSet((await getWorkoutDetail(db, id))!, previous, 'kg', 'one')!;
    assert.equal(warm.text, '40 kg × 8');
    assert.equal(warm.warmups.length, 0);
  });
});
