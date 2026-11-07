/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findExerciseByName, listExercises } from './exercises';
import { newId } from './id';
import { getExerciseSessions, getMuscleLog, getTemplateWork, getUpNext, getWorkoutWork, fillSets } from './recommend';
import { getSettings, updateSetting } from './settings';
import { newTemplateDraft, saveTemplate } from './templates';
import { openTestDb } from './test-db';
import type { Db } from './types';
import { applyWatchWorkout } from './watch';
import {
  addExercisesToWorkout,
  addSet,
  completeSet,
  deleteWorkout,
  finishWorkout,
  getActiveWorkout,
  getWorkoutDetail,
  startPlannedWorkout,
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

describe('getWorkoutWork', () => {
  it('counts one workout\'s working sets, leaving out warm-ups and other workouts', async () => {
    const { db, bench } = await setup();
    await lifted(db, bench.id, 60, [8, 8, 8, 8]);
    const id = await lifted(db, bench.id, 60, [8, 8]);
    assert.deepEqual(await getWorkoutWork(db, id), [{ name: bench.name, muscle: 'chest', sets: 2 }]);
  });

  it('is empty for a workout it doesn\'t know', async () => {
    const { db } = await setup();
    assert.deepEqual(await getWorkoutWork(db, 'nothing'), []);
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

const hour = 3_600_000;

async function finished(db: Db, hoursAgo: number, names: string[]) {
  const library = await listExercises(db);
  const at = Date.now() - hoursAgo * hour;
  const row = (position: number) => ({
    id: newId(),
    tag: 'normal' as const,
    weight_kg: 20 + position,
    reps: 10,
    seconds: null,
    completed_at: at + position,
    updated_at: at + position,
    previous: null,
  });
  await applyWatchWorkout(db, {
    id: newId(),
    template_id: null,
    name: 'Morning workout',
    started_at: at,
    ended_at: at + hour,
    rest_ends_at: null,
    rest_seconds: null,
    updated_at: at + hour,
    exercises: names.map((name) => {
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
        sets: [row(1), row(2), row(3)],
      };
    }),
  });
}

async function armDay(db: Db) {
  const library = await listExercises(db);
  const draft = newTemplateDraft();
  draft.name = 'Arms Day';
  draft.exercises = ['Bicep Curl (Dumbbell)', 'Overhead Triceps Extension (Cable)'].map((name) => ({
    id: newId(),
    exercise_id: library.find((e) => e.name === name)!.id,
    superset_id: null,
    rest_seconds: null,
    notes: '',
    sets: [{ id: newId(), tag: 'normal', weight_kg: 10, reps: 10, seconds: null }],
  }));
  await saveTemplate(db, draft);
}

describe('planned workouts', () => {
  it('replaces the only template the day after arms, and starts with last time\'s sets', async () => {
    const db = await openTestDb();
    await armDay(db);
    await finished(db, 18, ['Bicep Curl (Dumbbell)', 'Overhead Triceps Extension (Cable)', 'Hammer Curl (Dumbbell)']);
    await finished(db, 72, ['Lateral Raise (Dumbbell)', 'Bench Press (Barbell)', 'Incline Bench Press (Dumbbell)']);

    const next = await getUpNext(db, Date.now());
    assert.equal(next?.template, undefined);
    assert.ok(next?.plan);

    const id = await startPlannedWorkout(db, next.plan);
    const workout = await getWorkoutDetail(db, id);

    assert.equal((await getActiveWorkout(db))?.id, id);
    assert.equal(workout?.name, next.plan.name);
    assert.equal(workout?.template_id, null);
    assert.equal(workout?.exercises.length, 3);
    for (const { sets } of workout!.exercises) {
      assert.deepEqual(sets.map((set) => set.weight_kg), [21, 22, 23]);
      assert.ok(sets.every((set) => set.completed_at === null));
    }
  });
});
