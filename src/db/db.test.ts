/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, startOfDay, startOfWeek } from '../lib/days';
import { setProgress } from '../lib/today';
import { exerciseLibrary } from './exercise-library';
import {
  createExercise,
  deleteExercise,
  exercisesById,
  findExerciseByName,
  getExercise,
  getExerciseHistory,
  listExercises,
  listRecentExercises,
  mergeExercise,
} from './exercises';
import { addLibraryExercises, migrate, migrations } from './migrations';
import { getSettings, updateSetting } from './settings';
import {
  createFolder,
  deleteFolder,
  duplicateTemplate,
  exerciseNamesByTemplate,
  getTemplateDraft,
  getTemplatePreview,
  lastDoneByTemplate,
  listTemplates,
  newTemplateDraft,
  reorderTemplates,
  saveTemplate,
  saveWorkoutAsTemplate,
} from './templates';
import { openTestDb } from './test-db';
import { deleteBodyWeight, listBodyWeight, logBodyWeight } from './body-weight';
import { getSchedule, setScheduleDay } from './schedule';
import { deleteWater, listWater, logWater, waterByDay } from './water';
import type { Db, WorkoutSet } from './types';
import {
  addExercisesToWorkout,
  addSet,
  adjustRest,
  isToHold,
  restOver,
  carryDown,
  changeSet,
  completeSet,
  copyWorkout,
  countWorkouts,
  createSuperset,
  deleteWorkout,
  finishWorkout,
  getActiveWorkout,
  getShareDone,
  getFinishSummary,
  getPreviousWorkout,
  getPreviousSets,
  getTrainingDays,
  getWeekWorkouts,
  getWorkoutDetail,
  listHistory,
  listRecordsSince,
  listTrainingLog,
  fillFromPrevious,
  matchPrevious,
  moveWorkoutExercise,
  removeWorkoutExercise,
  replaceWorkoutExercise,
  restoreSet,
  deleteSet,
  startRest,
  startWorkout,
  uncompleteSet,
  updateSet,
  updateWorkout,
  updateWorkoutExercise,
} from './workouts';

async function logWorkout(
  db: Db,
  exerciseId: string,
  sets: { weight: number; reps: number; tag?: WorkoutSet['tag'] }[],
) {
  const id = await startWorkout(db);
  await addExercisesToWorkout(db, id, [exerciseId]);
  const [we] = (await getWorkoutDetail(db, id))!.exercises;
  for (let i = 1; i < sets.length; i++) await addSet(db, we.id);
  const detail = (await getWorkoutDetail(db, id))!;
  for (const [i, s] of detail.exercises[0].sets.entries()) {
    await updateSet(db, s.id, { weight_kg: sets[i].weight, reps: sets[i].reps, tag: sets[i].tag ?? 'normal' });
    await completeSet(db, s.id);
  }
  await finishWorkout(db, id);
  return id;
}

describe('migrations', () => {
  it('seeds the exercise library and default settings', async () => {
    const db = await openTestDb();
    assert.equal((await listExercises(db)).length, exerciseLibrary.length);
    assert.deepEqual(await getSettings(db), {
      unit: 'kg',
      default_rest_seconds: 90,
      water_goal_ml: 2500,
      step_goal: 10000,
      water_reminders: true,
      workout_reminder: '',
      evening_reminder: '21:00',
      rest_alerts: true,
      alarms_due: false,
      review_reminder: '20:00',
      interval_work: 40,
      interval_rest: 20,
      interval_rounds: 8,
      accent: 'burgundy',
      training_goal: 'muscle',
      protein_goal: 0,
      protein_reminder: '',
      health_connected: true,
      background_steps_asked: false,
      health_write: false,
      health_write_since: 0,
      health_heart: false,
      name: '',
      onboarded: false,
      ai_allow: false,
      ai_heart: false,
      voice_logging: false,
      today_choice: '',
      share_card: '',
      workout_view: 'table',
      trainer: false,
    });
  });

  it('is safe to run again', async () => {
    const db = await openTestDb();
    await migrate(db);
    assert.equal((await listExercises(db)).length, exerciseLibrary.length);
  });

  it('adds new library exercises to an older database, but not over an imported one or a deleted one', async () => {
    const db = await openTestDb();
    await db.runAsync(
      "DELETE FROM exercise WHERE id IN ('pull-up-weighted', 'chin-up-weighted', 'chest-dip-weighted')",
    );
    await db.runAsync("UPDATE exercise SET deleted_at = 1 WHERE id = 'triceps-dip-weighted'");
    const imported = await createExercise(db, {
      name: 'Pull Up (Weighted)',
      kind: 'weight_reps',
      equipment: 'other',
      muscle: 'full_body',
    });
    await addLibraryExercises(db);
    const names = (await listExercises(db)).map((e) => e.name);
    assert.ok(names.includes('Chin-Up (Weighted)') && names.includes('Chest Dip (Weighted)'));
    assert.ok(!names.includes('Pull-Up (Weighted)') && !names.includes('Triceps Dip (Weighted)'));
    assert.ok((await listExercises(db)).some((e) => e.id === imported));
  });

  it('turns help from a machine negative, and settles unchecked sets in finished workouts', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['pull-up-assisted', 'bench-press-barbell']);
    const { exercises } = (await getWorkoutDetail(db, id))!;
    for (const e of exercises) {
      await updateSet(db, e.sets[0].id, { weight_kg: 30, reps: 8 });
      await completeSet(db, e.sets[0].id);
    }
    await finishWorkout(db, id);
    // As an older version left them: a filled set and an empty one, neither checked.
    const [assisted] = exercises;
    for (const [position, reps] of [
      [1, 6],
      [2, null],
    ]) {
      await db.runAsync(
        `INSERT INTO workout_set (id, workout_exercise_id, position, tag, weight_kg, reps, created_at, updated_at)
         VALUES (?, ?, ?, 'normal', NULL, ?, 1, 1)`,
        `old-${position}`,
        assisted.id,
        position,
        reps,
      );
    }
    // The migration that does it, run again over what an older version left.
    await migrations[7](db);

    const after = (await getWorkoutDetail(db, id))!;
    assert.deepEqual(
      after.exercises.map((e) => e.sets.map((s) => [s.weight_kg, s.reps, s.completed_at != null])),
      [
        [
          [-30, 8, true],
          [null, 6, true],
        ],
        [[30, 8, true]],
      ],
    );
  });

  it('lists no ways into an account signed in before they were kept', async () => {
    const db = await openTestDb();
    await db.execAsync('ALTER TABLE account DROP COLUMN identities');
    await db.runAsync(
      "INSERT INTO account (id, email, name, photo, cursor) VALUES (1, 'sam@example.com', 'Sam', NULL, 4)",
    );
    await migrations[10](db);
    assert.deepEqual(await db.getFirstAsync('SELECT email, name, photo, cursor, identities FROM account'), {
      email: 'sam@example.com',
      name: 'Sam',
      photo: null,
      cursor: 4,
      identities: '[]',
    });
  });

  it('adds heart rate to a phone that has workouts already, keeping them', async () => {
    const db = await openTestDb();
    await db.execAsync(`
      DROP TRIGGER workout_soft_delete_heart;
      DROP TRIGGER workout_heart_insert_health;
      DROP TABLE workout_heart;
    `);
    await db.runAsync(
      "INSERT INTO workout (id, name, started_at, ended_at, created_at, updated_at) VALUES ('w', 'Push', 1, 2, 1, 1)",
    );
    await migrations[11](db);
    const triggers = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE '%heart%' ORDER BY name",
    );
    assert.deepEqual(
      triggers.map((t) => t.name),
      ['workout_heart_insert_health', 'workout_soft_delete_heart'],
    );
    await db.runAsync("INSERT INTO workout_heart (workout_id, samples, created_at) VALUES ('w', '[]', 1)");
    assert.equal((await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM workout'))!.n, 1);
  });

  it('gives Weekly Review its table on a phone that skipped it, and leaves one that has it', async () => {
    const db = await openTestDb();
    await db.runAsync("INSERT INTO weekly_review (week_start, data) VALUES (1, '{}')");
    await migrations[14](db);
    assert.equal((await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM weekly_review'))!.n, 1);
    // As a test build from another branch left it: numbered as if its migration ran, without its table.
    await db.execAsync('DROP TABLE weekly_review; PRAGMA user_version = 14;');
    await migrate(db);
    await db.runAsync("INSERT INTO weekly_review (week_start, data) VALUES (2, '{}')");
  });

  it('gives a phone that has protein the tables that came after, and leaves the watch’s that a test build made', async () => {
    const db = await openTestDb();
    await db.runAsync("INSERT INTO protein (id, grams, logged_at, created_at, updated_at) VALUES ('p', 30, 1, 1, 1)");
    await db.runAsync("INSERT INTO health_by_watch (workout_id) VALUES ('w')");
    await db.execAsync('DROP TRIGGER workout_soft_delete_review; DROP TABLE workout_review; PRAGMA user_version = 17;');
    await migrate(db);
    assert.equal((await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))!.user_version, migrations.length);
    await db.runAsync("INSERT INTO workout_review (workout_id, data, created_at) VALUES ('w', '{}', 1)");
    assert.equal((await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM protein'))!.n, 1);
    assert.equal((await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM health_by_watch'))!.n, 1);
  });

  it('drops the half reps an import once kept, and leaves the rest as it was', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['squat-barbell']);
    const we = (await getWorkoutDetail(db, id))!.exercises[0];
    await addSet(db, we.id);
    const read = async () => (await getWorkoutDetail(db, id))!.exercises[0].sets;
    for (const [i, set] of (await read()).entries()) {
      await db.runAsync('UPDATE workout_set SET weight_kg = 62.5, reps = ? WHERE id = ?', [7.5, 7][i], set.id);
    }
    const [half, whole] = await read();
    await db.execAsync('PRAGMA user_version = 19;');
    await migrate(db);
    const sets = await read();
    assert.deepEqual(sets.map((s) => [s.weight_kg, s.reps]), [[62.5, 7], [62.5, 7]]);
    assert.ok(sets[0].updated_at > half.updated_at);
    assert.equal(sets[1].updated_at, whole.updated_at);
  });

  it('gives every library exercise a unique id', () => {
    assert.equal(new Set(exerciseLibrary.map((e) => e.id)).size, exerciseLibrary.length);
  });
});

describe('settings', () => {
  it('falls back to burgundy for an accent it no longer knows', async () => {
    const db = await openTestDb();
    await updateSetting(db, 'accent', 'teal');
    assert.equal((await getSettings(db)).accent, 'teal');
    await db.runAsync("UPDATE setting SET value = 'neon' WHERE key = 'accent'");
    assert.equal((await getSettings(db)).accent, 'burgundy');
  });
  it('totals finished workouts for the training log, without warm-ups', async () => {
    const db = await openTestDb();
    const [exercise] = await listExercises(db);
    await logWorkout(db, exercise.id, [
      { weight: 40, reps: 10, tag: 'warmup' },
      { weight: 100, reps: 5 },
      { weight: 100, reps: 3 },
    ]);
    await startWorkout(db);
    const log = await listTrainingLog(db);
    assert.equal(log.length, 1);
    assert.equal(log[0].volume_kg, 800);
    assert.equal(log[0].reps, 8);
  });
  it('updates unit and rest', async () => {
    const db = await openTestDb();
    await updateSetting(db, 'unit', 'lb');
    await updateSetting(db, 'default_rest_seconds', 120);
    await updateSetting(db, 'water_reminders', false);
    assert.deepEqual(await getSettings(db), {
      unit: 'lb',
      default_rest_seconds: 120,
      water_goal_ml: 2500,
      step_goal: 10000,
      water_reminders: false,
      workout_reminder: '',
      evening_reminder: '21:00',
      rest_alerts: true,
      alarms_due: false,
      review_reminder: '20:00',
      interval_work: 40,
      interval_rest: 20,
      interval_rounds: 8,
      accent: 'burgundy',
      training_goal: 'muscle',
      protein_goal: 0,
      protein_reminder: '',
      health_connected: true,
      background_steps_asked: false,
      health_write: false,
      health_write_since: 0,
      health_heart: false,
      name: '',
      onboarded: false,
      ai_allow: false,
      ai_heart: false,
      voice_logging: false,
      today_choice: '',
      share_card: '',
      workout_view: 'table',
      trainer: false,
    });
  });
});

describe('water', () => {
  it('lists a day, deletes, and totals the last seven days', async () => {
    const db = await openTestDb();
    const today = startOfDay(new Date(2026, 10, 5, 12).getTime());
    const at = (day: number, hour: number) => addDays(today, day) + hour * 3_600_000;
    await logWater(db, 250, at(0, 9));
    const mistake = await logWater(db, 500, at(0, 10));
    await logWater(db, 300, at(-1, 23.9));
    await logWater(db, 100, at(-7, 12)); // eight days back: outside the week
    await deleteWater(db, mistake);
    assert.deepEqual(
      (await listWater(db, today)).map((w) => w.ml),
      [250],
    );
    const week = await waterByDay(db, today);
    assert.equal(week.length, 7);
    assert.equal(week[6].day, today);
    assert.deepEqual(
      week.map((d) => d.ml),
      [0, 0, 0, 0, 0, 300, 250],
    );
  });
});

describe('body weight', () => {
  const today = startOfDay(new Date(2026, 10, 5, 12).getTime());
  const at = (day: number, hour: number) => addDays(today, day) + hour * 3_600_000;

  it('lists newest first and deletes', async () => {
    const db = await openTestDb();
    await logBodyWeight(db, 82, at(-2, 8));
    const mistake = await logBodyWeight(db, 28, at(-1, 8));
    await logBodyWeight(db, 81.5, at(0, 8));
    await deleteBodyWeight(db, mistake);
    assert.deepEqual(
      (await listBodyWeight(db)).map((w) => w.kg),
      [81.5, 82],
    );
  });

  it('keeps one weight a day: logging again replaces it', async () => {
    const db = await openTestDb();
    const first = await logBodyWeight(db, 82, at(0, 7));
    const second = await logBodyWeight(db, 81.2, at(0, 21));
    await logBodyWeight(db, 80, at(1, 0.1));
    assert.equal(second, first);
    assert.deepEqual(
      (await listBodyWeight(db)).map((w) => [w.kg, w.logged_at]),
      [
        [80, at(1, 0.1)],
        [81.2, at(0, 21)],
      ],
    );
  });

  it('logs again on a day whose weight was deleted', async () => {
    const db = await openTestDb();
    await deleteBodyWeight(db, await logBodyWeight(db, 82, at(0, 7)));
    await logBodyWeight(db, 81, at(0, 8));
    assert.deepEqual(
      (await listBodyWeight(db)).map((w) => w.kg),
      [81],
    );
  });
});

describe('weekly schedule', () => {
  it('holds one template a day, which can be changed or cleared', async () => {
    const db = await openTestDb();
    assert.equal((await getSchedule(db)).size, 0);
    await setScheduleDay(db, 1, 'push');
    await setScheduleDay(db, 3, 'pull');
    await setScheduleDay(db, 1, 'legs');
    await setScheduleDay(db, 3, null);
    await setScheduleDay(db, 5, null);
    assert.deepEqual([...(await getSchedule(db))], [[1, 'legs']]);
  });
});

describe('exercises', () => {
  it('filters by search, muscle and equipment', async () => {
    const db = await openTestDb();
    const names = (await listExercises(db, { search: 'bench', equipment: 'dumbbell', muscle: 'chest' })).map(
      (e) => e.name,
    );
    assert.deepEqual(names, [
      'Bench Press (Dumbbell)',
      'Decline Bench Press (Dumbbell)',
      'Incline Bench Press (Dumbbell)',
    ]);
  });

  it('searches by words in any order, with or without hyphens and brackets', async () => {
    const db = await openTestDb();
    const search = async (text: string) => (await listExercises(db, { search: text })).map((e) => e.name);
    assert.ok((await search('dumbbell bench')).includes('Bench Press (Dumbbell)'));
    assert.deepEqual(await search('incline dumbbell bench'), ['Incline Bench Press (Dumbbell)']);
    assert.ok((await search('pullup')).includes('Pull-Up'));
    assert.ok((await search('pull up')).includes('Pull-Up'));
    assert.ok((await search('PULL-UP (assisted')).includes('Pull-Up (Assisted)'));
    assert.deepEqual(await search('bench zebra'), []);
    assert.equal((await search('  ')).length, exerciseLibrary.length);
    // A wildcard is only a character.
    assert.deepEqual(await search('%'), []);
  });

  it('searches without regard to accents or case, in any script', async () => {
    const db = await openTestDb();
    for (const name of ['Écarté Couché', 'Überkopfdrücken', 'Жим Лёжа'])
      await createExercise(db, { name, kind: 'weight_reps', equipment: 'barbell', muscle: 'chest' });
    const found = async (search: string) => (await listExercises(db, { search })).map((e) => e.name);
    for (const search of ['Écarté', 'écarté', 'ecarte', 'COUCHE']) assert.deepEqual(await found(search), ['Écarté Couché'], search);
    assert.deepEqual(await found('uberkopf'), ['Überkopfdrücken']);
    assert.deepEqual(await found('жим лежа'), ['Жим Лёжа']);
    // The same name, however it's typed, isn't free.
    assert.equal((await findExerciseByName(db, ' жим лёжа '))?.name, 'Жим Лёжа');
    assert.equal(await findExerciseByName(db, 'Жим'), null);
  });

  it('keeps a deleted custom exercise to name it where it is still used', async () => {
    const db = await openTestDb();
    const id = await createExercise(db, { name: 'Belt Squat', kind: 'weight_reps', equipment: 'machine', muscle: 'quads' });
    await deleteExercise(db, id);
    assert.ok(!(await listExercises(db)).some((e) => e.id === id));
    assert.equal((await exercisesById(db)).get(id)?.name, 'Belt Squat');
  });

  it('creates and deletes custom exercises, never built-ins', async () => {
    const db = await openTestDb();
    const id = await createExercise(db, {
      name: ' Zercher Squat ',
      kind: 'weight_reps',
      equipment: 'barbell',
      muscle: 'quads',
    });
    assert.equal((await listExercises(db, { search: 'zercher' }))[0].name, 'Zercher Squat');
    await deleteExercise(db, id);
    await deleteExercise(db, 'squat-barbell');
    assert.equal((await listExercises(db, { search: 'zercher' })).length, 0);
    assert.equal((await getExercise(db, 'squat-barbell'))?.deleted_at, null);
  });

  it('finds an existing name regardless of case, ignoring deleted ones', async () => {
    const db = await openTestDb();
    assert.equal((await findExerciseByName(db, ' landmine press '))?.id, 'landmine-press');
    const id = await createExercise(db, {
      name: 'Zercher Squat',
      kind: 'weight_reps',
      equipment: 'barbell',
      muscle: 'quads',
    });
    await deleteExercise(db, id);
    assert.equal(await findExerciseByName(db, 'zercher squat'), null);
  });

  it('merges a custom exercise into another: its workouts and templates follow, and it is deleted', async () => {
    const db = await openTestDb();
    const mine = await createExercise(db, {
      name: 'Bench',
      kind: 'weight_reps',
      equipment: 'barbell',
      muscle: 'chest',
    });
    const workoutId = await logWorkout(db, mine, [{ weight: 80, reps: 5 }]);
    const draft = newTemplateDraft();
    draft.name = 'Push';
    draft.exercises = [{ id: 'te', exercise_id: mine, superset_id: null, rest_seconds: null, notes: '', sets: [] }];
    await saveTemplate(db, draft);
    // One of each that's deleted, and one that never used it.
    await deleteWorkout(db, await logWorkout(db, mine, [{ weight: 60, reps: 5 }]));
    await logWorkout(db, 'squat-barbell', [{ weight: 100, reps: 5 }]);
    const uses = () =>
      db.getAllAsync<{ id: string; exercise_id: string; updated_at: number }>(
        `SELECT id, exercise_id, updated_at FROM workout_exercise
         UNION ALL SELECT id, exercise_id, updated_at FROM template_exercise ORDER BY id`,
      );
    const before = await uses();

    await mergeExercise(db, mine, 'bench-press-barbell');

    assert.deepEqual(
      (await getExerciseHistory(db, 'bench-press-barbell')).map((s) => s.workout_id),
      [workoutId],
    );
    assert.equal((await getTemplateDraft(db, draft.id))!.exercises[0].exercise_id, 'bench-press-barbell');
    assert.ok((await getExercise(db, mine))!.deleted_at);
    assert.equal(
      (await listExercises(db, { search: 'bench' })).some((e) => e.id === mine),
      false,
    );
    // Every row that moved is newer, for sync to send, and nothing else is.
    assert.deepEqual((await uses()).map((row, i) => [row.exercise_id, row.updated_at > before[i].updated_at]).sort(), [
      ['bench-press-barbell', true],
      ['bench-press-barbell', true],
      ['bench-press-barbell', true],
      ['squat-barbell', false],
    ]);
  });

  it('merges only a custom exercise, and only into one that is still there', async () => {
    const db = await openTestDb();
    const custom = (name: string) =>
      createExercise(db, { name, kind: 'weight_reps', equipment: 'barbell', muscle: 'chest' });
    const mine = await custom('Bench');
    const gone = await custom('Press');
    await deleteExercise(db, gone);
    await logWorkout(db, mine, [{ weight: 80, reps: 5 }]);
    await logWorkout(db, 'squat-barbell', [{ weight: 100, reps: 5 }]);

    await mergeExercise(db, 'squat-barbell', mine);
    await mergeExercise(db, mine, mine);
    await mergeExercise(db, mine, gone);
    await mergeExercise(db, mine, 'no-such-exercise');

    assert.equal((await getExercise(db, 'squat-barbell'))!.deleted_at, null);
    assert.equal((await getExercise(db, mine))!.deleted_at, null);
    assert.equal((await getExerciseHistory(db, 'squat-barbell')).length, 1);
    assert.equal((await getExerciseHistory(db, mine)).length, 1);
  });
});

describe('workouts', () => {
  it('stores edits in the order they were made, even when an earlier one is slow to reach the database', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    let calls = 0;
    // As on the phone, where a write is several steps on other threads and a later one can overtake.
    const racing = {
      ...db,
      runAsync: async (...args: Parameters<typeof db.runAsync>) => {
        if (calls++ === 0) await new Promise((resolve) => setTimeout(resolve, 5));
        return db.runAsync(...args);
      },
    } as typeof db;
    await Promise.all([updateWorkout(racing, id, { name: 'Pus' }), updateWorkout(racing, id, { name: 'Push' })]);
    assert.equal((await getWorkoutDetail(db, id))?.name, 'Push');
    calls = 0;
    await Promise.all([updateSetting(racing, 'name', 'Ni'), updateSetting(racing, 'name', 'Niv')]);
    assert.equal((await getSettings(db)).name, 'Niv');
  });

  it('knows when each template was last done, by link or by name', async () => {
    const db = await openTestDb();
    const workoutId = await logWorkout(db, 'squat-barbell', [{ weight: 100, reps: 5 }]);
    const saved = (await saveWorkoutAsTemplate(db, workoutId))!;
    const { started_at } = (await getWorkoutDetail(db, workoutId))!;
    assert.deepEqual(await lastDoneByTemplate(db), new Map([[saved, started_at]]));
  });

  it('counts finished workouts today and since Monday', async () => {
    const db = await openTestDb();
    const thursday = startOfDay(new Date(2026, 10, 5, 12).getTime());
    for (const day of [0, -3, -4]) {
      const id = await logWorkout(db, 'squat-barbell', [{ weight: 100, reps: 5 }]);
      await db.runAsync('UPDATE workout SET started_at = ? WHERE id = ?', addDays(thursday, day) + 3_600_000, id);
    }
    await startWorkout(db); // in progress: not counted
    assert.deepEqual(await countWorkouts(db, thursday), { today: 1, week: 2 });
  });

  it('allows only one workout in progress', async () => {
    const db = await openTestDb();
    await startWorkout(db);
    await assert.rejects(startWorkout(db));
  });

  it('tells the share of a workout that is done, without what was taken out of it', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    assert.equal(await getShareDone(db, id), 0);
    await addExercisesToWorkout(db, id, ['squat-barbell', 'leg-press-machine']);
    const [squat, press] = (await getWorkoutDetail(db, id))!.exercises;
    await addSet(db, squat.id);
    const [one, two] = (await getWorkoutDetail(db, id))!.exercises[0].sets;
    await completeSet(db, one.id, { weight_kg: 100, reps: 5, seconds: null });
    const detail = (await getWorkoutDetail(db, id))!;
    const { done: checked, total } = setProgress(detail.exercises);
    assert.equal(await getShareDone(db, id), checked / total);
    await removeWorkoutExercise(db, press.id);
    assert.equal(await getShareDone(db, id), 0.5);
    await deleteSet(db, two.id);
    assert.equal(await getShareDone(db, id), 1);
  });

  it('finishing drops unchecked sets and empty exercises', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['squat-barbell', 'leg-press-machine']);
    const [squat] = (await getWorkoutDetail(db, id))!.exercises;
    await addSet(db, squat.id);
    await completeSet(db, squat.sets[0].id, { weight_kg: 100, reps: 5, seconds: null });
    await finishWorkout(db, id);

    const detail = (await getWorkoutDetail(db, id))!;
    assert.ok(detail.ended_at);
    assert.equal(detail.exercises.length, 1);
    assert.deepEqual(
      detail.exercises[0].sets.map((s) => [s.weight_kg, s.reps]),
      [[100, 5]],
    );
    assert.equal(await getActiveWorkout(db), null);
  });

  it('concurrent edits to one set keep every column', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['squat-barbell']);
    const set = (await getWorkoutDetail(db, id))!.exercises[0].sets[0];
    await Promise.all([updateSet(db, set.id, { weight_kg: 60 }), updateSet(db, set.id, { reps: 8 })]);
    const saved = (await getWorkoutDetail(db, id))!.exercises[0].sets[0];
    assert.deepEqual([saved.weight_kg, saved.reps], [60, 8]);
  });

  it('a new set copies the values of the last one', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['squat-barbell']);
    const first = (await getWorkoutDetail(db, id))!.exercises[0].sets[0];
    await updateSet(db, first.id, { weight_kg: 100, reps: 5, tag: 'warmup' });
    await completeSet(db, first.id);
    await addSet(db, first.workout_exercise_id);
    const second = (await getWorkoutDetail(db, id))!.exercises[0].sets[1];
    assert.deepEqual([second.weight_kg, second.reps, second.tag, second.completed_at], [100, 5, 'normal', null]);
  });

  it('completing keeps typed values and fills empty ones', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['squat-barbell']);
    const set = (await getWorkoutDetail(db, id))!.exercises[0].sets[0];
    await updateSet(db, set.id, { reps: 3 });
    await completeSet(db, set.id, { weight_kg: 100, reps: 5, seconds: null });
    const done = (await getWorkoutDetail(db, id))!.exercises[0].sets[0];
    assert.deepEqual([done.weight_kg, done.reps], [100, 3]);
    assert.ok(done.completed_at);
  });

  it('previous sets come from the latest finished workout', async () => {
    const db = await openTestDb();
    await logWorkout(db, 'squat-barbell', [{ weight: 100, reps: 5 }]);
    await logWorkout(db, 'squat-barbell', [
      { weight: 60, reps: 8, tag: 'warmup' },
      { weight: 110, reps: 5 },
    ]);
    const previous = await getPreviousSets(db, 'squat-barbell', await startWorkout(db));
    assert.deepEqual(
      previous.map((s) => [s.tag, s.weight_kg]),
      [
        ['warmup', 60],
        ['normal', 110],
      ],
    );
  });

  it('previous sets for a past workout come from the one before it, not itself', async () => {
    const db = await openTestDb();
    await logWorkout(db, 'squat-barbell', [{ weight: 100, reps: 5 }]);
    const second = await logWorkout(db, 'squat-barbell', [{ weight: 110, reps: 5 }]);
    await logWorkout(db, 'squat-barbell', [{ weight: 120, reps: 5 }]);
    const previous = await getPreviousSets(db, 'squat-barbell', second);
    assert.deepEqual(
      previous.map((s) => s.weight_kg),
      [100],
    );
  });

  it("starts a template's sets from last time, and its own values only past those", async () => {
    const db = await openTestDb();
    await logWorkout(db, 'bench-press-barbell', [
      { weight: 80, reps: 5 },
      { weight: 82.5, reps: 4 },
    ]);
    const draft = newTemplateDraft();
    draft.name = 'Push';
    const set = (id: string, weight_kg: number | null, reps: number | null) =>
      ({ id, tag: 'normal', weight_kg, reps, seconds: null }) as const;
    draft.exercises = [
      {
        id: 'te',
        exercise_id: 'bench-press-barbell',
        superset_id: null,
        rest_seconds: null,
        notes: '',
        // Saved weeks ago: a and b are stale, c is a set added since, d was left empty.
        sets: [set('a', 60, 8), set('b', 85, null), set('c', 90, 6), set('d', null, null)],
      },
    ];
    await saveTemplate(db, draft);
    const workout = (await getWorkoutDetail(db, await startWorkout(db, draft.id)))!;
    assert.deepEqual(
      workout.exercises[0].sets.map((s) => [s.weight_kg, s.reps]),
      [
        [80, 5],
        [82.5, 4],
        [90, 6],
        [90, 6],
      ],
    );
  });

  it("an exercise added to a workout starts with last time's first set", async () => {
    const db = await openTestDb();
    await logWorkout(db, 'squat-barbell', [
      { weight: 60, reps: 10, tag: 'warmup' },
      { weight: 100, reps: 5 },
    ]);
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['squat-barbell']);
    const [first] = (await getWorkoutDetail(db, id))!.exercises[0].sets;
    assert.deepEqual([first.tag, first.weight_kg, first.reps], ['normal', 100, 5]);
  });

  it('a new set fills what the last one left empty from the same set last time', async () => {
    const db = await openTestDb();
    await logWorkout(db, 'squat-barbell', [
      { weight: 100, reps: 5 },
      { weight: 105, reps: 3 },
    ]);
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['squat-barbell']);
    const first = (await getWorkoutDetail(db, id))!.exercises[0].sets[0];
    await updateSet(db, first.id, { weight_kg: null, reps: 6 });
    await addSet(db, first.workout_exercise_id);
    const second = (await getWorkoutDetail(db, id))!.exercises[0].sets[1];
    assert.deepEqual([second.weight_kg, second.reps], [105, 6]);
  });

  it('fills from the set above only within a tag', () => {
    const values = (tag: WorkoutSet['tag'], weight_kg: number | null) => ({
      tag,
      weight_kg,
      reps: null,
      seconds: null,
    });
    const filled = fillFromPrevious(
      [values('warmup', 40), values('normal', null), values('normal', 90), values('normal', null)],
      [],
    );
    assert.deepEqual(
      filled.map((s) => s.weight_kg),
      [40, null, 90, 90],
    );
  });

  it('matches previous sets by tag and position within the tag', () => {
    const prev = (id: string, tag: WorkoutSet['tag']) => ({ id, tag }) as WorkoutSet;
    const previous = [prev('pw1', 'warmup'), prev('p1', 'normal'), prev('p2', 'normal')];
    const sets = [
      { id: 'a', tag: 'warmup' as const },
      { id: 'b', tag: 'warmup' as const },
      { id: 'c', tag: 'normal' as const },
      { id: 'd', tag: 'normal' as const },
      { id: 'e', tag: 'drop' as const },
    ];
    const match = matchPrevious(sets, previous);
    assert.deepEqual(
      sets.map((s) => match.get(s.id)?.id ?? null),
      ['pw1', null, 'p1', 'p2', null],
    );
  });

  it('summarises history, excluding warm-ups from volume', async () => {
    const db = await openTestDb();
    await logWorkout(db, 'bench-press-barbell', [
      { weight: 40, reps: 10, tag: 'warmup' },
      { weight: 80, reps: 5 },
      { weight: 80, reps: 5 },
    ]);
    const [summary] = await listHistory(db);
    assert.equal(summary.set_count, 3);
    assert.equal(summary.volume_kg, 800);
    assert.deepEqual(summary.exercises, [{ name: 'Bench Press (Barbell)', muscle: 'chest', set_count: 3 }]);
  });

  it('counts records in history against earlier workouts only', async () => {
    const db = await openTestDb();
    const ids = [
      await logWorkout(db, 'bench-press-barbell', [{ weight: 80, reps: 5 }]),
      await logWorkout(db, 'bench-press-barbell', [{ weight: 85, reps: 5 }]),
      await logWorkout(db, 'bench-press-barbell', [{ weight: 82.5, reps: 5 }]),
    ];
    const history = await listHistory(db);
    // Newest first: the 82.5 doesn't beat 85; the 85 beats 80; the first has nothing to beat.
    assert.deepEqual(
      history.map((w) => w.record_count),
      [0, 1, 0],
    );
    // The finish screen agrees.
    for (const id of ids) {
      assert.equal((await getFinishSummary(db, id))!.record_count, history.find((w) => w.id === id)!.record_count);
    }
  });

  it('lists recent exercises, last logged first', async () => {
    const db = await openTestDb();
    await logWorkout(db, 'bench-press-barbell', [{ weight: 80, reps: 5 }]);
    await logWorkout(db, 'squat-barbell', [{ weight: 100, reps: 5 }]);
    const dropped = await logWorkout(db, 'pull-up', [{ weight: 0, reps: 8 }]);
    await deleteWorkout(db, dropped);
    await logWorkout(db, 'bench-press-barbell', [{ weight: 80, reps: 5 }]);
    const active = await startWorkout(db);
    await addExercisesToWorkout(db, active, ['deadlift-barbell']);
    const ids = (await listRecentExercises(db)).map((e) => e.id);
    assert.deepEqual(ids, ['bench-press-barbell', 'squat-barbell']);
  });

  it('sums up a finished workout: its number, volume, sets and records', async () => {
    const db = await openTestDb();
    const first = await logWorkout(db, 'bench-press-barbell', [{ weight: 80, reps: 5 }]);
    const second = await logWorkout(db, 'bench-press-barbell', [
      { weight: 40, reps: 10, tag: 'warmup' },
      { weight: 85, reps: 5 },
    ]);
    const a = await getFinishSummary(db, first);
    assert.equal(a?.number, 1);
    assert.equal(a?.record_count, 0);
    const b = await getFinishSummary(db, second);
    assert.equal(b?.number, 2);
    assert.equal(b?.set_count, 2);
    assert.equal(b?.volume_kg, 425);
    assert.equal(b?.record_count, 1);
    const heavy = (await getWorkoutDetail(db, second))!.exercises[0].sets[1];
    assert.deepEqual(b?.record_set_ids, [heavy.id]);
  });

  it('finds the workout before from the same template, or of the same name without one', async () => {
    const db = await openTestDb();
    const draft = { ...newTemplateDraft(), name: 'Pull B' };
    await saveTemplate(db, draft);
    const fromTemplate = async () => {
      const id = await logWorkout(db, 'pull-up', [{ weight: 0, reps: 8 }]);
      await db.runAsync("UPDATE workout SET template_id = ?, name = 'Pull B' WHERE id = ?", draft.id, id);
      return id;
    };
    const named = async (name: string) => {
      const id = await logWorkout(db, 'bench-press-barbell', [{ weight: 80, reps: 5 }]);
      await db.runAsync('UPDATE workout SET name = ? WHERE id = ?', name, id);
      return id;
    };

    const first = await fromTemplate();
    const other = await named('Pull B');
    const second = await fromTemplate();
    // A workout of the same name without the template isn't the one before.
    assert.equal((await getPreviousWorkout(db, second))?.id, first);
    assert.equal(await getPreviousWorkout(db, first), null);

    const a = await named('Arms');
    await named('Legs');
    const b = await named('Arms');
    assert.equal((await getPreviousWorkout(db, b))?.id, a);
    assert.equal((await getPreviousWorkout(db, a))?.id ?? null, null);
    await deleteWorkout(db, a);
    assert.equal(await getPreviousWorkout(db, b), null);
    assert.equal((await getPreviousWorkout(db, other))?.id ?? null, null);
  });

  it('lists the new bests of the workouts since a time, newest first', async () => {
    const db = await openTestDb();
    const week = startOfWeek(Date.now());
    const at = async (id: string, time: number) => {
      await db.runAsync('UPDATE workout SET started_at = ? WHERE id = ?', time, id);
      return id;
    };
    await at(await logWorkout(db, 'bench-press-barbell', [{ weight: 80, reps: 5 }]), addDays(week, -14));
    await at(await logWorkout(db, 'bench-press-barbell', [{ weight: 82.5, reps: 5 }]), addDays(week, -3));
    await at(await logWorkout(db, 'bench-press-barbell', [{ weight: 85, reps: 5 }]), week + 3_600_000);
    await at(await logWorkout(db, 'squat-barbell', [{ weight: 100, reps: 5 }]), week + 2 * 3_600_000);
    const latest = await at(await logWorkout(db, 'bench-press-barbell', [{ weight: 87.5, reps: 5 }]), week + 3 * 3_600_000);

    const records = await listRecordsSince(db, week);
    // A first squat beats nothing, and last week's best is before the week.
    assert.deepEqual(
      records.map((r) => [r.set.weight_kg, r.before.weight_kg, r.at]),
      [
        [87.5, 85, week + 3 * 3_600_000],
        [85, 82.5, week + 3_600_000],
      ],
    );
    await deleteWorkout(db, latest);
    assert.deepEqual((await listRecordsSince(db, week)).map((r) => r.set.weight_kg), [85]);
  });

  it('names each record with the best it beat, and lists every exercise with its best set', async () => {
    const db = await openTestDb();
    await logWorkout(db, 'bench-press-barbell', [
      { weight: 80, reps: 5 },
      { weight: 82.5, reps: 3 },
    ]);
    const id = await logWorkout(db, 'bench-press-barbell', [
      { weight: 40, reps: 10, tag: 'warmup' },
      { weight: 85, reps: 5 },
      { weight: 80, reps: 5 },
    ]);
    const summary = (await getFinishSummary(db, id))!;
    // 80 × 5 scores above 82.5 × 3, so it's the best that was beaten.
    assert.deepEqual(
      summary.records.map((r) => [r.name, r.set, r.before]),
      [
        [
          'Bench Press (Barbell)',
          { weight_kg: 85, reps: 5, seconds: null },
          { weight_kg: 80, reps: 5, seconds: null },
        ],
      ],
    );
    assert.deepEqual(
      summary.exercises.map((e) => [e.name, e.set_count, e.best, e.record]),
      [['Bench Press (Barbell)', 3, { weight_kg: 85, reps: 5, seconds: null }, true]],
    );
  });

  it('calls a workout the strongest of its name only when it beats an earlier one', async () => {
    const db = await openTestDb();
    const first = await logWorkout(db, 'squat-barbell', [{ weight: 100, reps: 5 }]);
    const lighter = await logWorkout(db, 'squat-barbell', [{ weight: 90, reps: 5 }]);
    const heavier = await logWorkout(db, 'squat-barbell', [{ weight: 110, reps: 5 }]);
    const renamed = await logWorkout(db, 'squat-barbell', [{ weight: 50, reps: 5 }]);
    await updateWorkout(db, renamed, { name: 'Something Else' });
    assert.equal((await getFinishSummary(db, first))!.strongest, false);
    assert.equal((await getFinishSummary(db, lighter))!.strongest, false);
    assert.equal((await getFinishSummary(db, heavier))!.strongest, true);
    // Nothing earlier of its name to beat.
    assert.equal((await getFinishSummary(db, renamed))!.strongest, false);
  });

  it('lists the days of the week with a finished workout', async () => {
    const db = await openTestDb();
    const thursday = startOfDay(new Date(2026, 10, 5, 12).getTime());
    for (const day of [0, -3, -4, 0]) {
      const id = await logWorkout(db, 'squat-barbell', [{ weight: 100, reps: 5 }]);
      await db.runAsync('UPDATE workout SET started_at = ? WHERE id = ?', addDays(thursday, day) + 3_600_000, id);
    }
    await startWorkout(db);
    assert.deepEqual(await getTrainingDays(db, startOfWeek(thursday)), [0, 3]);
  });

  it("lists a week's finished workouts with their day and totals", async () => {
    const db = await openTestDb();
    const thursday = startOfDay(new Date(2026, 10, 5, 12).getTime());
    const monday = await logWorkout(db, 'squat-barbell', [{ weight: 100, reps: 5 }]);
    const lastWeek = await logWorkout(db, 'squat-barbell', [{ weight: 90, reps: 5 }]);
    const today = await logWorkout(db, 'squat-barbell', [
      { weight: 60, reps: 5, tag: 'warmup' },
      { weight: 100, reps: 5 },
      { weight: 100, reps: 4 },
    ]);
    for (const [id, day] of [
      [monday, -3],
      [lastWeek, -4],
      [today, 0],
    ] as const) {
      await db.runAsync('UPDATE workout SET started_at = ? WHERE id = ?', addDays(thursday, day) + 3_600_000, id);
    }
    await startWorkout(db);
    const week = await getWeekWorkouts(db, startOfWeek(thursday));
    const todays = (await getFinishSummary(db, today))!;
    assert.deepEqual(
      week.map(({ day, volume_kg, set_count }) => ({ day, volume_kg, set_count })),
      [
        { day: 0, volume_kg: 500, set_count: 1 },
        { day: 3, volume_kg: 900, set_count: todays.set_count },
      ],
    );
  });

  it('copies a past workout as a new one in progress, sets unchecked', async () => {
    const db = await openTestDb();
    const pastId = await logWorkout(db, 'squat-barbell', [
      { weight: 60, reps: 5, tag: 'warmup' },
      { weight: 100, reps: 5 },
    ]);
    const id = (await copyWorkout(db, pastId))!;
    assert.equal((await getActiveWorkout(db))?.id, id);
    const [past, copy] = [(await getWorkoutDetail(db, pastId))!, (await getWorkoutDetail(db, id))!];
    assert.equal(copy.name, past.name);
    assert.equal(copy.ended_at, null);
    assert.deepEqual(
      copy.exercises[0].sets.map((s) => [s.tag, s.weight_kg, s.reps, s.completed_at]),
      [
        ['warmup', 60, 5, null],
        ['normal', 100, 5, null],
      ],
    );
    await assert.rejects(copyWorkout(db, pastId));
  });

  it('deleted workouts leave history and previous values', async () => {
    const db = await openTestDb();
    const id = await logWorkout(db, 'squat-barbell', [{ weight: 100, reps: 5 }]);
    await deleteWorkout(db, id);
    assert.equal((await listHistory(db)).length, 0);
    assert.equal((await getPreviousSets(db, 'squat-barbell', await startWorkout(db))).length, 0);
    assert.equal((await getExerciseHistory(db, 'squat-barbell')).length, 0);
  });

  it('dissolves a superset left with one exercise', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['bench-press-barbell', 'pull-up']);
    const [a, b] = (await getWorkoutDetail(db, id))!.exercises;
    await createSuperset(db, [a.id, b.id]);
    const grouped = (await getWorkoutDetail(db, id))!.exercises;
    assert.ok(grouped[0].superset_id && grouped[0].superset_id === grouped[1].superset_id);
    await removeWorkoutExercise(db, b.id);
    assert.equal((await getWorkoutDetail(db, id))!.exercises[0].superset_id, null);
  });

  it('a superset takes in the whole group of an exercise that is already in one', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['bench-press-barbell', 'pull-up', 'squat-barbell', 'leg-press-machine']);
    const [a, b, c, d] = (await getWorkoutDetail(db, id))!.exercises;
    await createSuperset(db, [a.id, b.id]);
    await createSuperset(db, [c.id, b.id]);
    const groups = (await getWorkoutDetail(db, id))!.exercises.map((e) => e.superset_id);
    assert.ok(groups[0] && groups[0] === groups[1] && groups[1] === groups[2]);
    assert.equal(groups[3], null);
    // Two groups joined through one member of each become one.
    await createSuperset(db, [d.id, c.id]);
    assert.equal(new Set((await getWorkoutDetail(db, id))!.exercises.map((e) => e.superset_id)).size, 1);
  });

  it('a superset leaves alone another workout that holds the same superset ids', async () => {
    const db = await openTestDb();
    const exercises = ['bench-press-barbell', 'pull-up', 'squat-barbell', 'leg-press-machine'];
    const pastId = await startWorkout(db);
    await addExercisesToWorkout(db, pastId, exercises);
    const [a, b, c, d] = (await getWorkoutDetail(db, pastId))!.exercises;
    await createSuperset(db, [a.id, b.id]);
    await createSuperset(db, [c.id, d.id]);
    for (const e of [a, b, c, d]) await completeSet(db, await addSet(db, e.id));
    await finishWorkout(db, pastId);
    const before = await db.getAllAsync<{ id: string; superset_id: string; updated_at: number }>(
      'SELECT id, superset_id, updated_at FROM workout_exercise WHERE workout_id = ? ORDER BY position',
      pastId,
    );
    // As a workout started from the same template on a watch, which keeps its superset ids.
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, exercises);
    const now = (await getWorkoutDetail(db, id))!.exercises;
    for (const [i, row] of before.entries()) {
      await db.runAsync('UPDATE workout_exercise SET superset_id = ? WHERE id = ?', row.superset_id, now[i].id);
    }
    await createSuperset(db, [now[1].id, now[2].id]);
    assert.equal(new Set(before.map((row) => row.superset_id)).size, 2);
    assert.equal(new Set((await getWorkoutDetail(db, id))!.exercises.map((e) => e.superset_id)).size, 1);
    assert.deepEqual(
      await db.getAllAsync('SELECT id, superset_id, updated_at FROM workout_exercise WHERE workout_id = ? ORDER BY position', pastId),
      before,
    );
  });

  it('replacing an exercise keeps its sets and tags, and starts them from the new one', async () => {
    const db = await openTestDb();
    await logWorkout(db, 'squat-barbell', [
      { weight: 60, reps: 5, tag: 'warmup' },
      { weight: 100, reps: 5 },
    ]);
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['bench-press-barbell']);
    const [entry] = (await getWorkoutDetail(db, id))!.exercises;
    await addSet(db, entry.id);
    await addSet(db, entry.id);
    await updateWorkoutExercise(db, entry.id, { rest_seconds: 30, notes: 'Pause' });
    const before = (await getWorkoutDetail(db, id))!.exercises[0].sets;
    await updateSet(db, before[0].id, { tag: 'warmup', weight_kg: 40, reps: 10 });
    await updateSet(db, before[1].id, { weight_kg: 80, reps: 8, rpe: 9 });
    await completeSet(db, before[0].id);
    await completeSet(db, before[1].id);

    await replaceWorkoutExercise(db, entry.id, 'squat-barbell');
    const [replaced] = (await getWorkoutDetail(db, id))!.exercises;
    assert.equal(replaced.exercise_id, 'squat-barbell');
    assert.equal(replaced.rest_seconds, null);
    assert.equal(replaced.notes, 'Pause');
    assert.deepEqual(
      replaced.sets.map((s) => [s.id, s.tag, s.weight_kg, s.reps, s.rpe, s.completed_at]),
      [
        [before[0].id, 'warmup', 60, 5, null, null],
        [before[1].id, 'normal', 100, 5, null, null],
        // Past the sets there were last time: from the set above.
        [before[2].id, 'normal', 100, 5, null, null],
      ],
    );

    // With nothing logged for the new exercise, the old numbers still go.
    await replaceWorkoutExercise(db, entry.id, 'leg-press-machine');
    const [empty] = (await getWorkoutDetail(db, id))!.exercises;
    assert.deepEqual(
      empty.sets.map((s) => [s.weight_kg, s.reps]),
      [
        [null, null],
        [null, null],
        [null, null],
      ],
    );
  });

  it('a finished workout only ever holds done sets, whatever is added or replaced', async () => {
    const db = await openTestDb();
    const id = await logWorkout(db, 'squat-barbell', [{ weight: 100, reps: 5 }]);
    const ended = (await getWorkoutDetail(db, id))!.ended_at;
    const [entry] = (await getWorkoutDetail(db, id))!.exercises;
    await addSet(db, entry.id);
    await addExercisesToWorkout(db, id, ['bench-press-barbell']);
    await replaceWorkoutExercise(db, entry.id, 'leg-press-machine');
    const sets = (await getWorkoutDetail(db, id))!.exercises.flatMap((e) => e.sets);
    assert.equal(sets.length, 3);
    assert.ok(sets.every((s) => s.completed_at != null));
    assert.equal(sets[1].completed_at, ended);
    assert.equal((await listHistory(db))[0].set_count, 3);
  });

  it('a deleted set comes back where it was', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['squat-barbell']);
    const [entry] = (await getWorkoutDetail(db, id))!.exercises;
    await addSet(db, entry.id);
    await addSet(db, entry.id);
    const ids = (await getWorkoutDetail(db, id))!.exercises[0].sets.map((s) => s.id);
    await deleteSet(db, ids[1]);
    assert.equal((await getWorkoutDetail(db, id))!.exercises[0].sets.length, 2);
    await restoreSet(db, ids[1]);
    assert.deepEqual(
      (await getWorkoutDetail(db, id))!.exercises[0].sets.map((s) => s.id),
      ids,
    );
  });

  it('reorders exercises', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['squat-barbell', 'leg-press-machine', 'leg-extension-machine']);
    const [, , last] = (await getWorkoutDetail(db, id))!.exercises;
    await moveWorkoutExercise(db, last.id, 0);
    assert.deepEqual(
      (await getWorkoutDetail(db, id))!.exercises.map((e) => e.exercise_id),
      ['leg-extension-machine', 'squat-barbell', 'leg-press-machine'],
    );
  });

  it('rest timer adjusts and ends when no time is left', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    const started = await startRest(db, id, 90);
    assert.equal(await adjustRest(db, id, 15), started + 15_000);
    let w = (await getActiveWorkout(db))!;
    assert.equal(w.rest_seconds, 105);
    assert.equal(w.rest_ends_at, started + 15_000);
    // Its own end ends it, and not one another phone or a watch has started since.
    await restOver(db, id, started);
    assert.ok((await getActiveWorkout(db))!.rest_ends_at != null);
    assert.equal(await adjustRest(db, id, -200), null);
    w = (await getActiveWorkout(db))!;
    assert.equal(w.rest_ends_at, null);
  });

  it('unchecking the last set checked ends the rest it started', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['squat-barbell']);
    await addSet(db, (await getWorkoutDetail(db, id))!.exercises[0].id);
    const [first, second] = (await getWorkoutDetail(db, id))!.exercises[0].sets;
    await completeSet(db, first.id);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await completeSet(db, second.id);
    await startRest(db, id, 90);
    // An earlier set didn't start it.
    assert.equal(await uncompleteSet(db, first.id), false);
    assert.notEqual((await getActiveWorkout(db))!.rest_ends_at, null);
    assert.equal(await uncompleteSet(db, second.id), true);
    assert.equal((await getActiveWorkout(db))!.rest_ends_at, null);
    assert.equal((await getWorkoutDetail(db, id))!.exercises[0].sets[1].completed_at, null);
  });

  it('a change to a set carries down to the unchecked sets below that held the same', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['squat-barbell']);
    const we = (await getWorkoutDetail(db, id))!.exercises[0];
    for (let i = 0; i < 5; i++) await addSet(db, we.id);
    const sets = (await getWorkoutDetail(db, id))!.exercises[0].sets;
    const plan: [WorkoutSet['tag'], number | null, number | null][] = [
      ['normal', 35, 10],
      ['warmup', 20, 10],
      ['normal', 35, 10],
      ['normal', 35, null],
      ['normal', 37.5, 10],
      ['normal', 35, 10],
    ];
    for (const [i, [tag, weight_kg, reps]] of plan.entries()) await updateSet(db, sets[i].id, { tag, weight_kg, reps });
    await updateSet(db, sets[0].id, { weight_kg: 40, reps: 8 });
    await carryDown(db, sets[0].id, { weight_kg: 35, reps: 10, seconds: null });
    const after = (await getWorkoutDetail(db, id))!.exercises[0].sets.map((s) => [s.weight_kg, s.reps]);
    // The warm-up has another tag; weight stops at 37.5, reps at the empty field.
    assert.deepEqual(after, [[40, 8], [20, 10], [40, 8], [40, null], [37.5, 10], [35, 10]]);

    // A checked set stays as logged, and so do the sets past it.
    await completeSet(db, sets[2].id);
    await updateSet(db, sets[0].id, { weight_kg: 45 });
    await carryDown(db, sets[0].id, { weight_kg: 40, reps: 8, seconds: null });
    assert.deepEqual((await getWorkoutDetail(db, id))!.exercises[0].sets.map((s) => s.weight_kg), [45, 20, 40, 40, 37.5, 35]);
  });

  it('an empty set below takes what is typed into the one above', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['squat-barbell']);
    const we = (await getWorkoutDetail(db, id))!.exercises[0];
    await addSet(db, we.id);
    const [first] = (await getWorkoutDetail(db, id))!.exercises[0].sets;
    await updateSet(db, first.id, { weight_kg: 35 });
    await carryDown(db, first.id, { weight_kg: null, reps: null, seconds: null });
    assert.deepEqual((await getWorkoutDetail(db, id))!.exercises[0].sets.map((s) => s.weight_kg), [35, 35]);
  });

  it('a change and what it carries down are one write', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['squat-barbell']);
    const we = (await getWorkoutDetail(db, id))!.exercises[0];
    for (let i = 0; i < 2; i++) await addSet(db, we.id);
    const sets = (await getWorkoutDetail(db, id))!.exercises[0].sets;
    for (const set of sets) await updateSet(db, set.id, { weight_kg: 40, reps: 8 });
    await changeSet(db, sets[0].id, { weight_kg: 42.5 }, { weight_kg: 40, reps: 8, seconds: null });
    const after = (await getWorkoutDetail(db, id))!.exercises[0].sets.map((s) => [s.weight_kg, s.reps]);
    assert.deepEqual(after, [[42.5, 8], [42.5, 8], [42.5, 8]]);
    // A value taken away goes too.
    await changeSet(db, sets[1].id, { reps: null }, { weight_kg: 42.5, reps: 8, seconds: null });
    assert.deepEqual((await getWorkoutDetail(db, id))!.exercises[0].sets.map((s) => s.reps), [8, null, null]);
  });

  it('a change begun before the set was logged elsewhere comes to nothing', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['squat-barbell']);
    await addSet(db, (await getWorkoutDetail(db, id))!.exercises[0].id);
    const read = async () => (await getWorkoutDetail(db, id))!.exercises[0].sets;
    const before = { weight_kg: 80, reps: 8, seconds: null };
    for (const set of await read()) await updateSet(db, set.id, before);
    const [first] = await read();
    // Logged on a watch, with the 8 of 82.5 typed here.
    await updateSet(db, first.id, { weight_kg: 82.5 });
    await completeSet(db, first.id);
    await changeSet(db, first.id, { weight_kg: 8 }, before, true);
    assert.deepEqual((await read()).map((s) => s.weight_kg), [82.5, 80]);
    // Changed once it's logged, it's put right.
    await changeSet(db, first.id, { weight_kg: 85 }, { ...before, weight_kg: 82.5 });
    assert.deepEqual((await read()).map((s) => s.weight_kg), [85, 80]);
  });

  it('a set is one to hold only while it’s there to do', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['plank', 'squat-barbell', 'plank']);
    const [plank, squat, other] = (await getWorkoutDetail(db, id))!.exercises.map((e) => ({ id: e.id, set: e.sets[0].id }));
    assert.equal(await isToHold(db, plank.set), true);
    assert.equal(await isToHold(db, squat.set), false);
    await completeSet(db, plank.set, { weight_kg: null, reps: null, seconds: 45 });
    assert.equal(await isToHold(db, plank.set), false);
    await removeWorkoutExercise(db, other.id);
    assert.equal(await isToHold(db, other.set), false);
    await uncompleteSet(db, plank.set);
    assert.equal(await isToHold(db, plank.set), true);
    await finishWorkout(db, id);
    assert.equal(await isToHold(db, plank.set), false);
  });

  it('two quick rest adjustments each build on the other', async () => {
    const db = await openTestDb();
    const id = await startWorkout(db);
    const started = await startRest(db, id, 90);
    const ends = await Promise.all([adjustRest(db, id, 15), adjustRest(db, id, 15)]);
    assert.deepEqual(ends, [started + 15_000, started + 30_000]);
  });
});

describe('templates', () => {
  it('previews a template with exercise names and kinds, in order', async () => {
    const db = await openTestDb();
    const draft = newTemplateDraft();
    draft.name = 'Pull';
    draft.exercises = [
      { id: 'a', exercise_id: 'pull-up', superset_id: null, rest_seconds: null, notes: '', sets: [] },
      { id: 'b', exercise_id: 'bench-press-barbell', superset_id: null, rest_seconds: null, notes: '', sets: [] },
    ];
    await saveTemplate(db, draft);
    const preview = (await getTemplatePreview(db, draft.id))!;
    assert.deepEqual(
      preview.exercises.map((e) => [e.name, e.kind]),
      [
        ['Pull-Up', 'bodyweight_reps'],
        ['Bench Press (Barbell)', 'weight_reps'],
      ],
    );
  });

  it('previews the sets a workout would start with: last time first, then its own', async () => {
    const db = await openTestDb();
    await logWorkout(db, 'squat-barbell', [{ weight: 100, reps: 5 }]);
    const set = (id: string, weight_kg: number | null, reps: number | null) => ({
      id,
      tag: 'normal' as const,
      weight_kg,
      reps,
      seconds: null,
    });
    const draft = newTemplateDraft();
    draft.name = 'Legs';
    draft.exercises = [
      {
        id: 'a',
        exercise_id: 'squat-barbell',
        superset_id: null,
        rest_seconds: null,
        notes: '',
        sets: [set('a1', 60, 8), set('a2', null, null)],
      },
      {
        id: 'b',
        exercise_id: 'leg-press-machine',
        superset_id: null,
        rest_seconds: null,
        notes: '',
        sets: [set('b1', null, null)],
      },
    ];
    await saveTemplate(db, draft);
    const preview = (await getTemplatePreview(db, draft.id))!;
    assert.deepEqual(
      preview.exercises.map((e) => e.sets.map((s) => [s.weight_kg, s.reps])),
      [
        [
          [100, 5],
          [100, 5],
        ],
        [[null, null]],
      ],
    );
  });

  it('saves a draft, edits it, and starts a workout from it', async () => {
    const db = await openTestDb();
    const draft = newTemplateDraft();
    draft.name = 'Push';
    draft.exercises = [
      {
        id: 'te1',
        exercise_id: 'bench-press-barbell',
        superset_id: 'ss',
        rest_seconds: 120,
        notes: '',
        sets: [
          { id: 's1', tag: 'warmup', weight_kg: 40, reps: 10, seconds: null },
          { id: 's2', tag: 'normal', weight_kg: 80, reps: 5, seconds: null },
        ],
      },
      { id: 'te2', exercise_id: 'triceps-pushdown-cable', superset_id: 'ss', rest_seconds: null, notes: '', sets: [] },
    ];
    await saveTemplate(db, draft);

    const edited = (await getTemplateDraft(db, draft.id))!;
    edited.exercises[0].sets = edited.exercises[0].sets.slice(1);
    edited.exercises.reverse();
    await saveTemplate(db, edited);

    const saved = (await getTemplateDraft(db, draft.id))!;
    assert.deepEqual(
      saved.exercises.map((e) => [e.exercise_id, e.sets.map((s) => s.id)]),
      [
        ['triceps-pushdown-cable', []],
        ['bench-press-barbell', ['s2']],
      ],
    );
    assert.equal((await listTemplates(db))[0].exercise_names, 'Triceps Pushdown (Cable), Bench Press (Barbell)');

    const workoutId = await startWorkout(db, draft.id);
    const workout = (await getWorkoutDetail(db, workoutId))!;
    assert.equal(workout.name, 'Push');
    assert.deepEqual(
      workout.exercises.map((e) => e.exercise_id),
      ['triceps-pushdown-cable', 'bench-press-barbell'],
    );
    assert.equal(workout.exercises[1].rest_seconds, 120);
    assert.equal(workout.exercises[1].sets[0].weight_kg, 80);
    assert.ok(workout.exercises[0].superset_id);
    assert.notEqual(workout.exercises[0].superset_id, 'ss');
    assert.equal(workout.exercises[0].superset_id, workout.exercises[1].superset_id);
  });

  it('saves a finished workout as a template', async () => {
    const db = await openTestDb();
    const workoutId = await logWorkout(db, 'squat-barbell', [
      { weight: 100, reps: 5 },
      { weight: 100, reps: 5 },
    ]);
    const templateId = (await saveWorkoutAsTemplate(db, workoutId))!;
    const draft = (await getTemplateDraft(db, templateId))!;
    assert.equal(draft.exercises[0].exercise_id, 'squat-barbell');
    assert.equal(draft.exercises[0].sets.length, 2);
  });

  it("names each template's exercises in order, one with a comma in its name as one", async () => {
    const db = await openTestDb();
    const curl = await createExercise(db, { name: 'Curl, Seated', kind: 'weight_reps', equipment: 'dumbbell', muscle: 'biceps' });
    const draft = newTemplateDraft();
    draft.name = 'Arms';
    const plain = { superset_id: null, rest_seconds: null, notes: '', sets: [] };
    draft.exercises = [
      { id: 'te1', exercise_id: 'triceps-pushdown-cable', ...plain },
      { id: 'te2', exercise_id: curl, ...plain },
    ];
    await saveTemplate(db, draft);
    assert.deepEqual(await exerciseNamesByTemplate(db), new Map([[draft.id, ['Triceps Pushdown (Cable)', 'Curl, Seated']]]));
  });

  it('deleting a folder keeps its templates', async () => {
    const db = await openTestDb();
    const folderId = await createFolder(db, 'PPL');
    const draft = newTemplateDraft(folderId);
    draft.name = 'Legs';
    await saveTemplate(db, draft);
    await deleteFolder(db, folderId);
    const [template] = await listTemplates(db);
    assert.equal(template.name, 'Legs');
    assert.equal(template.folder_id, null);
  });

  it('duplicates a template under the next free name, right after it, with everything in it', async () => {
    const db = await openTestDb();
    const folderId = await createFolder(db, 'PPL');
    const named = async (name: string, folder: string | null = null) => {
      const draft = newTemplateDraft(folder);
      draft.name = name;
      await saveTemplate(db, draft);
      return draft.id;
    };
    const push = newTemplateDraft(folderId);
    push.name = 'Push Day';
    push.notes = 'Slow negatives';
    push.exercises = [
      {
        id: 'te1',
        exercise_id: 'bench-press-barbell',
        superset_id: 'ss',
        rest_seconds: 120,
        notes: 'Pause',
        sets: [
          { id: 's1', tag: 'warmup', weight_kg: 40, reps: 10, seconds: null },
          { id: 's2', tag: 'normal', weight_kg: 80, reps: 5, seconds: null },
        ],
      },
      { id: 'te2', exercise_id: 'triceps-pushdown-cable', superset_id: 'ss', rest_seconds: null, notes: '', sets: [] },
      { id: 'te3', exercise_id: 'plank', superset_id: null, rest_seconds: 30, notes: '', sets: [] },
    ];
    await saveTemplate(db, push);
    await named('Pull Day');

    const copyId = (await duplicateTemplate(db, push.id))!;
    const names = async () => (await listTemplates(db)).map((t) => t.name);
    assert.deepEqual(await names(), ['Push Day', 'Push Day 2', 'Pull Day']);

    const copy = (await getTemplateDraft(db, copyId))!;
    assert.equal(copy.folder_id, folderId);
    assert.equal(copy.notes, 'Slow negatives');
    // The same contents in rows of its own, the superset under an id of its own.
    const [a, b, c] = copy.exercises;
    assert.ok(a.superset_id && a.superset_id !== 'ss');
    assert.equal(b.superset_id, a.superset_id);
    assert.equal(c.superset_id, null);
    const contents = (draft: typeof copy) =>
      draft.exercises.map(({ exercise_id, rest_seconds, notes, sets }) => ({
        exercise_id,
        rest_seconds,
        notes,
        sets: sets.map(({ id: _, ...set }) => set),
      }));
    assert.deepEqual(contents(copy), contents(push));
    const ids = (draft: typeof copy) => draft.exercises.flatMap((e) => [e.id, ...e.sets.map((s) => s.id)]);
    assert.equal(
      ids(copy).some((id) => ids(push).includes(id)),
      false,
    );
    assert.deepEqual(ids((await getTemplateDraft(db, push.id))!), ids(push));

    // The number counts on from the name's own, past any that's taken, whatever its case.
    await named('push day 3');
    await duplicateTemplate(db, copyId);
    await duplicateTemplate(db, push.id);
    assert.deepEqual(await names(), ['Push Day', 'Push Day 5', 'Push Day 2', 'Push Day 4', 'Pull Day', 'push day 3']);
    assert.equal(await duplicateTemplate(db, 'no-such-template'), null);
  });

  it('reorders the templates of a folder in the places they held, leaving the rest alone', async () => {
    const db = await openTestDb();
    const folderId = await createFolder(db, 'PPL');
    const ids: Record<string, string> = {};
    for (const [name, folder] of [
      ['Push', folderId],
      ['Run', null],
      ['Pull', folderId],
      ['Legs', folderId],
    ] as const) {
      const draft = newTemplateDraft(folder);
      draft.name = name;
      await saveTemplate(db, draft);
      ids[name] = draft.id;
    }
    const before = new Map((await listTemplates(db)).map((t) => [t.id, t.updated_at]));

    await reorderTemplates(db, [ids.Legs, ids.Push, ids.Pull]);

    const templates = await listTemplates(db);
    assert.deepEqual(
      templates.map((t) => t.name),
      ['Legs', 'Run', 'Push', 'Pull'],
    );
    // Only those that moved are newer, for sync to send.
    assert.deepEqual(
      templates.map((t) => t.updated_at > before.get(t.id)!),
      [true, false, true, true],
    );

    await reorderTemplates(db, [ids.Run, ids.Pull, ids.Push, ids.Legs]);
    assert.deepEqual(
      (await listTemplates(db)).map((t) => t.name),
      ['Run', 'Pull', 'Push', 'Legs'],
    );
  });
});
