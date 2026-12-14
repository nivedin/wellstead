/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Program } from '../lib/ai-protocol';

import { applyProgram, listProgramExercises, toAiExercises } from './program';
import { getPlannedNames, getSchedule, setScheduleDay } from './schedule';
import { getTemplateDraft, listFolders, listTemplates, newTemplateDraft, saveTemplate } from './templates';
import { openTestDb } from './test-db';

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
