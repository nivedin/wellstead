/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findExerciseByName } from './exercises';
import { getExerciseSessions, getMuscleLog, getTemplateWork, fillSets } from './recommend';
import { getSettings, updateSetting } from './settings';
import { newTemplateDraft, saveTemplate } from './templates';
import { openTestDb } from './test-db';
import type { Db } from './types';
import {
  addExercisesToWorkout,
  addSet,
  completeSet,
  deleteWorkout,
  finishWorkout,
  getWorkoutDetail,
  startWorkout,
  updateSet,
} from './workouts';

async function setup() {
  const db = await openTestDb();
  const bench = await findExerciseByName(db, 'Bench Press (Barbell)');
  assert.ok(bench);
  return { db, bench };
}

/** A finished workout: one warm-up, then a set of `kg` for each entry in `reps`. */
async function lifted(db: Db, exerciseId: string, kg: number, reps: number[]) {
  const id = await startWorkout(db);
  await addExercisesToWorkout(db, id, [exerciseId]);
  const [entry] = (await getWorkoutDetail(db, id))!.exercises;
  for (let i = 0; i < reps.length; i++) await addSet(db, entry.id);
  const [warmUp, ...working] = (await getWorkoutDetail(db, id))!.exercises[0].sets;
  await updateSet(db, warmUp.id, { tag: 'warmup', weight_kg: 20, reps: 10 });
  await completeSet(db, warmUp.id);
  for (const [i, set] of working.entries()) {
    await updateSet(db, set.id, { weight_kg: kg, reps: reps[i] });
    await completeSet(db, set.id);
  }
  await finishWorkout(db, id);
  return id;
}

describe('training goal', () => {
  it('defaults to building muscle and keeps a choice', async () => {
    const { db } = await setup();
    assert.equal((await getSettings(db)).training_goal, 'muscle');
    await updateSetting(db, 'training_goal', 'strength');
    assert.equal((await getSettings(db)).training_goal, 'strength');
  });
});

describe('getMuscleLog', () => {
  it('counts working sets per exercise, leaving out warm-ups', async () => {
    const { db, bench } = await setup();
    await lifted(db, bench.id, 60, [8, 8, 8]);
    const log = await getMuscleLog(db, 0);
    assert.equal(log.length, 1);
    assert.equal(log[0].name, bench.name);
    assert.equal(log[0].muscle, 'chest');
    assert.equal(log[0].sets, 3);
    assert.equal(log[0].hard_sets, 0);
  });

  it('marks sets to failure and very high RPE as hard', async () => {
    const { db, bench } = await setup();
    const id = await lifted(db, bench.id, 60, [8, 8, 8]);
    const sets = (await getWorkoutDetail(db, id))!.exercises[0].sets.filter((s) => s.tag === 'normal');
    await updateSet(db, sets[0].id, { tag: 'failure' });
    await updateSet(db, sets[1].id, { rpe: 9.5 });
    assert.equal((await getMuscleLog(db, 0))[0].hard_sets, 2);
  });

  it('leaves out deleted, unfinished and old workouts', async () => {
    const { db, bench } = await setup();
    await deleteWorkout(db, await lifted(db, bench.id, 60, [8]));
    const open = await startWorkout(db);
    await addExercisesToWorkout(db, open, [bench.id]);
    assert.deepEqual(await getMuscleLog(db, 0), []);
    await deleteWorkout(db, open);
    await lifted(db, bench.id, 60, [8]);
    assert.deepEqual(await getMuscleLog(db, Date.now() + 60_000), []);
  });
});

describe('getTemplateWork', () => {
  it('counts each exercise’s working sets', async () => {
    const { db, bench } = await setup();
    const draft = newTemplateDraft();
    draft.name = 'Push';
    draft.exercises = [
      {
        id: 'a',
        exercise_id: bench.id,
        superset_id: null,
        rest_seconds: null,
        notes: '',
        sets: [
          { id: 's1', tag: 'warmup', weight_kg: 20, reps: 10, seconds: null },
          { id: 's2', tag: 'normal', weight_kg: 60, reps: 8, seconds: null },
          { id: 's3', tag: 'normal', weight_kg: 60, reps: 8, seconds: null },
        ],
      },
    ];
    await saveTemplate(db, draft);
    const work = await getTemplateWork(db);
    assert.equal(work.length, 1);
    assert.equal(work[0].template_id, draft.id);
    assert.equal(work[0].name, bench.name);
    assert.equal(work[0].sets, 2);
  });
});

describe('getExerciseSessions', () => {
  it('returns the latest finished sessions before a workout, newest first', async () => {
    const { db, bench } = await setup();
    await lifted(db, bench.id, 50, [8]);
    await lifted(db, bench.id, 55, [8]);
    await lifted(db, bench.id, 60, [8]);
    await lifted(db, bench.id, 65, [8]);
    const current = await startWorkout(db);
    const sessions = await getExerciseSessions(db, bench.id, current);
    assert.deepEqual(
      sessions.map((s) => s.sets.find((x) => x.tag === 'normal')?.weight_kg),
      [65, 60, 55],
    );
  });
});

describe('fillSets', () => {
  it('writes the target to the given sets only', async () => {
    const { db, bench } = await setup();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, [bench.id]);
    const entry = (await getWorkoutDetail(db, id))!.exercises[0];
    const a = await addSet(db, entry.id);
    const b = await addSet(db, entry.id);
    const c = await addSet(db, entry.id);
    await fillSets(db, [a, b], { weight_kg: 62.5, reps: 8, seconds: null });
    const sets = (await getWorkoutDetail(db, id))!.exercises[0].sets;
    assert.deepEqual(
      sets.filter((s) => [a, b, c].includes(s.id)).map((s) => [s.weight_kg, s.reps]),
      [[62.5, 8], [62.5, 8], [null, null]],
    );
  });
});
