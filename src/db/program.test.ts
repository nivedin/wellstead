/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PastedExercise, PastedSet, Program } from '../lib/ai-protocol';

import {
  applyPasted,
  applyProgram,
  listLibrary,
  listProgramExercises,
  saveCopied,
  spreadWeek,
  startCopied,
  toAiExercises,
} from './program';
import { getPlannedNames, getSchedule, setScheduleDay } from './schedule';
import { getTemplateDraft, listFolders, listTemplates, newTemplateDraft, saveTemplate } from './templates';
import { openTestDb } from './test-db';
import { completeSet, finishWorkout, getActiveWorkout, getWorkoutDetail, updateSet } from './workouts';

describe('program exercises', () => {
  it('lists only the equipment chosen, without cardio', async () => {
    const db = await openTestDb();
    const list = await listProgramExercises(db, ['dumbbell', 'bodyweight']);
    assert.ok(list.length > 10);
    assert.ok(list.every((e) => (e.equipment === 'dumbbell' || e.equipment === 'bodyweight') && e.muscle !== 'cardio'));
    assert.deepEqual(Object.keys(toAiExercises(list)[0]).sort(), ['equipment', 'kind', 'muscle', 'name']);
  });
});

describe('applying a program', () => {
  it('writes a folder of templates and replaces the weekly schedule', async () => {
    const db = await openTestDb();
    await saveTemplate(db, { ...newTemplateDraft(), name: 'Old' });
    const old = (await listTemplates(db))[0];
    await setScheduleDay(db, 0, old.id);
    await setScheduleDay(db, 2, old.id);

    const exercises = await listProgramExercises(db, ['barbell', 'bodyweight']);
    const squat = exercises.findIndex((e) => e.name === 'Squat (Barbell)');
    const plank = exercises.findIndex((e) => e.name === 'Plank');
    assert.ok(squat >= 0 && plank >= 0);
    const program: Program = {
      name: 'Upper Lower',
      workouts: [
        {
          name: 'Lower',
          exercises: [
            { exercise: squat, sets: 3, reps: 5, seconds: null, rest_seconds: 180 },
            { exercise: plank, sets: 2, reps: null, seconds: 45, rest_seconds: 60 },
          ],
        },
        { name: 'Upper', exercises: [{ exercise: squat, sets: 1, reps: 8, seconds: null, rest_seconds: 90 }] },
      ],
      week: [
        { weekday: 1, workout: 0 },
        { weekday: 2, workout: 1 },
        { weekday: 4, workout: 0 },
      ],
    };

    const folderId = await applyProgram(db, program, exercises);

    assert.deepEqual(
      (await listFolders(db)).map((f) => [f.id, f.name]),
      [[folderId, 'Upper Lower']],
    );
    assert.deepEqual([...(await getPlannedNames(db))].sort(), [
      [1, 'Lower'],
      [2, 'Upper'],
      [4, 'Lower'],
    ]);
    assert.equal((await getSchedule(db)).has(0), false);

    const lower = (await listTemplates(db)).find((t) => t.name === 'Lower');
    assert.equal(lower?.folder_id, folderId);
    const draft = await getTemplateDraft(db, lower!.id);
    assert.deepEqual(
      draft?.exercises.map((e) => [e.exercise_id, e.rest_seconds, e.sets.map((s) => [s.weight_kg, s.reps, s.seconds])]),
      [
        [
          exercises[squat].id,
          180,
          [
            [null, 5, null],
            [null, 5, null],
            [null, 5, null],
          ],
        ],
        [
          exercises[plank].id,
          60,
          [
            [null, null, 45],
            [null, null, 45],
          ],
        ],
      ],
    );
  });
});

const set = (fields: Partial<PastedSet> = {}): PastedSet => ({
  tag: 'normal',
  reps: 5,
  reps_high: null,
  seconds: null,
  weight_kg: null,
  percent: null,
  ...fields,
});

const pastedLine = (fields: Partial<PastedExercise>): PastedExercise => ({
  line: '',
  exercise: null,
  sets: [set(), set(), set()],
  rest_seconds: null,
  superset: null,
  note: null,
  doubt: null,
  ...fields,
});

describe('applying a pasted program', () => {
  it('writes each set as written, the weight only where the exercise takes one, with supersets and notes', async () => {
    const db = await openTestDb();
    await saveTemplate(db, { ...newTemplateDraft(), name: 'Old' });
    const old = (await listTemplates(db))[0];
    await setScheduleDay(db, 3, old.id);
    const library = await listLibrary(db);
    const squat = library.find((e) => e.name === 'Squat (Barbell)')!;
    const plank = library.find((e) => e.name === 'Plank')!;
    const program = {
      name: 'Strong 5x5',
      workouts: [
        {
          name: 'A',
          exercises: [
            pastedLine({
              sets: [set({ tag: 'warmup', reps: 8, weight_kg: 60 }), set({ weight_kg: 100 }), set({ tag: 'failure', weight_kg: 100 })],
              rest_seconds: 180,
              superset: 'A',
              note: 'RPE 8',
            }),
            pastedLine({ sets: [set({ reps: null, seconds: 60, weight_kg: 20 })], superset: 'A' }),
          ],
        },
      ],
      week: [],
    };

    const folderId = await applyPasted(db, program, [[squat, plank]], null);

    assert.deepEqual(
      (await listFolders(db)).map((f) => [f.id, f.name]),
      [[folderId, 'Strong 5x5']],
    );
    // Without a week, the schedule stays as it was.
    assert.equal((await getSchedule(db)).get(3), old.id);
    const a = (await listTemplates(db)).find((t) => t.name === 'A')!;
    const draft = await getTemplateDraft(db, a.id);
    assert.deepEqual(
      draft?.exercises.map((e) => [
        e.exercise_id,
        e.rest_seconds,
        e.notes,
        e.sets.map((s) => [s.tag, s.weight_kg, s.reps, s.seconds]),
      ]),
      [
        [
          squat.id,
          180,
          'RPE 8',
          [
            ['warmup', 60, 8, null],
            ['normal', 100, 5, null],
            ['failure', 100, 5, null],
          ],
        ],
        [plank.id, null, '', [['normal', null, null, 60]]],
      ],
    );
    const [first, second] = draft!.exercises;
    assert.ok(first.superset_id && first.superset_id === second.superset_id);
  });

  it('replaces the weekly schedule when given a week', async () => {
    const db = await openTestDb();
    const [squat] = await listLibrary(db);
    const program = {
      name: 'Two',
      workouts: [
        { name: 'A', exercises: [pastedLine({})] },
        { name: 'B', exercises: [pastedLine({})] },
      ],
      week: [],
    };
    await applyPasted(db, program, [[squat], [squat]], spreadWeek(2));
    assert.deepEqual([...(await getPlannedNames(db))].sort(), [
      [1, 'A'],
      [4, 'B'],
    ]);
  });
});

describe('one copied workout', () => {
  const upper = {
    name: 'Upper A',
    exercises: [
      pastedLine({ rest_seconds: 90, superset: '1', sets: [set({ reps: 8 }), set({ reps: 8 })] }),
      pastedLine({ rest_seconds: 90, superset: '1', note: 'slow' }),
    ],
  };

  it('is saved as a template on its own, in no folder, and leaves the week alone', async () => {
    const db = await openTestDb();
    const library = await listLibrary(db);
    const id = await saveCopied(db, upper, library.slice(0, 2));
    const draft = await getTemplateDraft(db, id);
    assert.equal(draft?.name, 'Upper A');
    assert.equal(draft?.folder_id, null);
    assert.deepEqual(
      draft?.exercises.map((e) => [e.exercise_id, e.rest_seconds, e.notes, e.sets.length]),
      [
        [library[0].id, 90, '', 2],
        [library[1].id, 90, 'slow', 3],
      ],
    );
    assert.ok(draft!.exercises[0].superset_id && draft!.exercises[0].superset_id === draft!.exercises[1].superset_id);
    assert.deepEqual(await listFolders(db), []);
    assert.equal((await getSchedule(db)).size, 0);
  });

  it('starts as a workout, with last time’s weight where none is written, and saves no template', async () => {
    const db = await openTestDb();
    const bench = (await listLibrary(db)).find((e) => e.name === 'Bench Press (Barbell)')!;
    const once = await startCopied(db, { name: 'Before', exercises: [pastedLine({ sets: [set()] })] }, [bench]);
    const done = (await getWorkoutDetail(db, once))!.exercises[0].sets[0];
    await updateSet(db, done.id, { weight_kg: 80, reps: 8 });
    await completeSet(db, done.id);
    await finishWorkout(db, once);

    const id = await startCopied(db, { name: 'Upper A', exercises: [pastedLine({ sets: [set({ reps: 5 })] })] }, [bench]);
    assert.equal((await getActiveWorkout(db))?.id, id);
    const workout = (await getWorkoutDetail(db, id))!;
    assert.equal(workout.name, 'Upper A');
    assert.equal(workout.template_id, null);
    assert.deepEqual(workout.exercises[0].sets.map((s) => [s.weight_kg, s.reps, s.completed_at]), [[80, 5, null]]);
    assert.deepEqual(await listTemplates(db), []);
    // One at a time, as every workout.
    await assert.rejects(startCopied(db, upper, [bench, bench]));
  });
});

describe('spreading a week', () => {
  it('gives each workout its own day, Monday first, at most seven', () => {
    assert.deepEqual(
      spreadWeek(3).map((d) => d.weekday),
      [1, 3, 5],
    );
    assert.equal(spreadWeek(7).length, 7);
    assert.equal(new Set(spreadWeek(7).map((d) => d.weekday)).size, 7);
  });
});
