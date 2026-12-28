/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addClient,
  copyTemplates,
  getClient,
  listClients,
  noteTraining,
  removeClient,
  renameClient,
  shareExercises,
} from './clients';
import { createExercise, deleteExercise, getExercise, listExercises, updateExercise } from './exercises';
import { belongsTo, clientOf, ownerOf } from './owner';
import { getSettings, updateSetting } from './settings';
import { endAccount } from './sync';
import { getTemplateDraft, listTemplates, newTemplateDraft, saveTemplate, type TemplateDraft } from './templates';
import { openTestDb } from './test-db';
import type { Db } from './types';
import {
  addExercisesToWorkout,
  addSet,
  completeSet,
  deleteWorkout,
  endRest,
  finishWorkout,
  getActiveWorkout,
  getWorkoutDetail,
  listHistory,
  startRest,
  startWorkout,
  updateWorkout,
} from './workouts';

/** A trainer's phone with one client on it. */
async function phone(name = 'Maya'): Promise<{ own: Db; id: string; db: Db }> {
  const own = await openTestDb();
  const id = await addClient(own, name);
  return { own, id, db: await clientDb(own, id) };
}

async function clientDb(own: Db, id: string): Promise<Db> {
  const db = await openTestDb();
  belongsTo(db, id, own);
  await shareExercises(own, db);
  return db;
}

const benchPress = 'bench-press-barbell';
const row = { name: 'Garage Row', kind: 'weight_reps', equipment: 'machine', muscle: 'back' } as const;

/** Push Day as the trainer does it: a superset, and their own weights. */
function pushDay(second: string): TemplateDraft {
  const draft = newTemplateDraft();
  const set = (n: number) => ({ id: `${draft.id}-${n}`, tag: 'normal' as const, weight_kg: 100, reps: 8, seconds: null });
  return {
    ...draft,
    name: 'Push Day',
    notes: 'Slow on the way down',
    exercises: [
      { id: `${draft.id}-a`, exercise_id: benchPress, superset_id: 's', rest_seconds: 120, notes: 'Elbows in', sets: [set(1), set(2)] },
      { id: `${draft.id}-b`, exercise_id: second, superset_id: 's', rest_seconds: null, notes: '', sets: [set(3)] },
    ],
  };
}

describe('a trainer’s clients', () => {
  it('are listed by name, whatever its case or accents', async () => {
    const own = await openTestDb();
    for (const name of ['maya', 'Zoë', 'Élodie', '  Arjun  ']) await addClient(own, name);
    assert.deepEqual(
      (await listClients(own)).map((client) => client.name),
      ['Arjun', 'Élodie', 'maya', 'Zoë'],
    );
  });

  it('take a new name, and never an empty one', async () => {
    const { own, id } = await phone();
    await renameClient(own, id, ' Maya R ');
    assert.equal((await getClient(own, id))?.name, 'Maya R');
    await renameClient(own, id, '  ');
    assert.equal((await getClient(own, id))?.name, 'Maya R');
  });

  it('are gone once removed', async () => {
    const { own, id } = await phone();
    await removeClient(own, id);
    assert.deepEqual(await listClients(own), []);
    assert.equal(await getClient(own, id), null);
  });

  it('are listed with who’s training now, since when, and till when they rest', async () => {
    const { own, id, db } = await phone();
    const listed = async () => {
      await noteTraining(own, db, id);
      const [{ training_since, rest_ends_at }] = await listClients(own);
      return [training_since, rest_ends_at];
    };
    assert.deepEqual(await listed(), [null, null]);

    const first = await startWorkout(db);
    await updateWorkout(db, first, { started_at: 1000 });
    assert.deepEqual(await listed(), [1000, null]);
    await startRest(db, first, 90, 2000);
    assert.deepEqual(await listed(), [1000, 92_000]);
    await endRest(db, first);
    assert.deepEqual(await listed(), [1000, null]);
    await startRest(db, first, 90, 2000);
    await finishWorkout(db, first);
    assert.deepEqual(await listed(), [null, null]);

    // Thrown away is over too.
    const second = await startWorkout(db);
    assert.notDeepEqual(await listed(), [null, null]);
    await deleteWorkout(db, second);
    assert.deepEqual(await listed(), [null, null]);
  });

  it('are listed with the workout they’re at and how far through it, or their last and its day', async () => {
    const { own, id, db } = await phone();
    const listed = async () => {
      await noteTraining(own, db, id);
      const [{ workout, sets_done, sets_total, last_at }] = await listClients(own);
      return [workout, sets_done, sets_total, last_at];
    };
    assert.deepEqual((await listClients(own))[0].workout, '');
    assert.deepEqual(await listed(), ['', null, null, null]);

    const workout = await startWorkout(db);
    await updateWorkout(db, workout, { name: 'Push Day', started_at: 1000 });
    assert.deepEqual(await listed(), ['Push Day', 0, 0, null]);
    await addExercisesToWorkout(db, workout, ['squat-barbell']);
    const [squat] = (await getWorkoutDetail(db, workout))!.exercises;
    await addSet(db, squat.id);
    const [first] = (await getWorkoutDetail(db, workout))!.exercises[0].sets;
    await db.runAsync('UPDATE workout_set SET weight_kg = 60, reps = 5, completed_at = 1500 WHERE id = ?', first.id);
    assert.deepEqual(await listed(), ['Push Day', 1, 2, null]);
    await finishWorkout(db, workout);
    assert.deepEqual(await listed(), ['Push Day', null, null, 1000]);
  });

  it('go when the trainer signs out, and stay when only the account is deleted', async () => {
    const { own } = await phone();
    await updateSetting(own, 'trainer', true);
    await endAccount(own, { keepData: true });
    assert.equal((await listClients(own)).length, 1);
    assert.equal((await getSettings(own)).trainer, true);
    await endAccount(own, { keepData: false });
    assert.deepEqual(await listClients(own), []);
    assert.equal((await getSettings(own)).trainer, false);
  });
});

describe('a client’s database', () => {
  it('knows whose it is, and the phone’s own is nobody’s', async () => {
    const { own, id, db } = await phone();
    assert.equal(clientOf(db), id);
    assert.equal(ownerOf(db), own);
    assert.equal(clientOf(own), null);
    assert.equal(ownerOf(own), own);
  });

  it('keeps their workouts apart from the trainer’s and from each other’s, all under way at once', async () => {
    const { own, db: maya } = await phone();
    const arjun = await clientDb(own, await addClient(own, 'Arjun'));
    for (const db of [own, maya, arjun]) {
      const workout = await startWorkout(db);
      assert.equal((await getActiveWorkout(db))?.id, workout);
      for (const other of [own, maya, arjun]) if (other !== db) assert.equal(await getWorkoutDetail(other, workout), null);
    }
  });
});

describe('a client’s settings', () => {
  it('are the phone’s, whatever their own database says', async () => {
    const { own, db } = await phone();
    await updateSetting(own, 'unit', 'lb');
    await updateSetting(own, 'accent', 'ember');
    await updateSetting(own, 'default_rest_seconds', 150);
    await db.runAsync("INSERT INTO setting (key, value, updated_at) VALUES ('unit', 'kg', 1), ('default_rest_seconds', '30', 1)");
    const { unit, accent, default_rest_seconds } = await getSettings(db);
    assert.deepEqual([unit, accent, default_rest_seconds], ['lb', 'ember', 150]);
  });

  it('but for their name, their goal and their workout for today', async () => {
    const { own, db } = await phone();
    await updateSetting(own, 'name', 'Sam');
    await updateSetting(own, 'training_goal', 'strength');
    await updateSetting(own, 'today_choice', 'mine');
    assert.equal((await getSettings(db)).name, '');
    assert.equal((await getSettings(db)).training_goal, 'muscle');
    assert.equal((await getSettings(db)).today_choice, '');

    await updateSetting(db, 'training_goal', 'lean');
    await updateSetting(db, 'today_choice', 'theirs');
    assert.equal((await getSettings(db)).training_goal, 'lean');
    assert.equal((await getSettings(db)).today_choice, 'theirs');
    assert.equal((await getSettings(own)).today_choice, 'mine');
    assert.equal((await getSettings(own)).training_goal, 'strength');
  });

  it('are changed for the phone from a client’s page', async () => {
    const { own, db } = await phone();
    await updateSetting(db, 'workout_view', 'one');
    assert.equal((await getSettings(own)).workout_view, 'one');
    assert.equal((await getSettings(db)).workout_view, 'one');
  });

  it('never have the trainer’s microphone or health app', async () => {
    const { own, db } = await phone();
    await updateSetting(own, 'voice_logging', true);
    await updateSetting(own, 'health_connected', true);
    await updateSetting(own, 'health_write', true);
    const { voice_logging, health_connected, health_write } = await getSettings(db);
    assert.deepEqual([voice_logging, health_connected, health_write], [false, false, false]);
  });
});

describe('an exercise the trainer made', () => {
  it('is there for a client as it is now, with the client’s own rest and unit', async () => {
    const { own, db } = await phone();
    const id = await createExercise(own, row);
    await updateExercise(own, id, { rest_seconds: 60 });
    await shareExercises(own, db);
    const theirs = await getExercise(db, id);
    assert.equal(theirs?.name, 'Garage Row');
    assert.equal(theirs?.is_custom, 1);

    await updateExercise(db, id, { rest_seconds: 180, unit: 'lb' });
    await updateExercise(own, id, { name: 'Garage T-Bar Row', muscle: 'back' });
    await shareExercises(own, db);
    const after = await getExercise(db, id);
    assert.equal(after?.name, 'Garage T-Bar Row');
    assert.equal(after?.rest_seconds, 180);
    assert.equal(after?.unit, 'lb');
    assert.equal((await getExercise(own, id))?.unit, null);
  });

  it('stays deleted for a client it was deleted for', async () => {
    const { own, db } = await phone();
    const id = await createExercise(own, row);
    await shareExercises(own, db);
    await deleteExercise(db, id);
    await shareExercises(own, db);
    assert.equal((await listExercises(db, { search: 'garage' })).length, 0);
    assert.equal((await listExercises(own, { search: 'garage' })).length, 1);
  });

  it('made or renamed on a client’s page is the trainer’s too, once', async () => {
    const { own, db } = await phone();
    const id = await createExercise(db, row);
    assert.equal((await getExercise(own, id))?.name, 'Garage Row');
    await updateExercise(db, id, { name: 'Garage Pulldown', unit: 'lb' });
    assert.equal((await getExercise(own, id))?.name, 'Garage Pulldown');
    assert.equal((await getExercise(own, id))?.unit, null);
    await shareExercises(own, db);
    assert.equal((await listExercises(db, { search: 'garage' })).length, 1);
  });

  it('is written to nothing when there’s nothing new', async () => {
    const { own, db } = await phone();
    const id = await createExercise(own, row);
    await shareExercises(own, db);
    const before = await getExercise(db, id);
    await shareExercises(own, db);
    assert.deepEqual(await getExercise(db, id), before);
  });
});

describe('copyTemplates', () => {
  it('gives a client the workout without the trainer’s weights, as one of their own', async () => {
    const { own, db } = await phone();
    const custom = await createExercise(own, row);
    const draft = pushDay(custom);
    await saveTemplate(own, draft);

    // The client's database hasn't heard of the new exercise yet.
    await copyTemplates(own, db, [draft.id]);
    const [theirs] = await listTemplates(db);
    assert.equal(theirs.name, 'Push Day');
    assert.notEqual(theirs.id, draft.id);
    const copy = (await getTemplateDraft(db, theirs.id))!;
    assert.equal(copy.notes, 'Slow on the way down');
    assert.deepEqual(copy.exercises.map((e) => e.exercise_id), [benchPress, custom]);
    assert.deepEqual(copy.exercises.map((e) => e.rest_seconds), [120, null]);
    assert.equal(copy.exercises[0].notes, 'Elbows in');
    assert.equal(copy.exercises[0].superset_id, copy.exercises[1].superset_id);
    assert.notEqual(copy.exercises[0].superset_id, 's');
    assert.deepEqual(
      copy.exercises.flatMap((e) => e.sets.map((s) => [s.weight_kg, s.reps])),
      [[null, 8], [null, 8], [null, 8]],
    );
    // And the trainer's stays as it was.
    assert.equal((await getTemplateDraft(own, draft.id))?.exercises[0].sets[0].weight_kg, 100);
  });

  it('keeps the order they were chosen in, after what the client has', async () => {
    const { own, db } = await phone();
    const named = async (name: string, to: Db) => {
      const draft = { ...pushDay('squat-barbell'), name };
      await saveTemplate(to, draft);
      return draft.id;
    };
    await named('Legs', db);
    const [push, pull] = [await named('Push', own), await named('Pull', own)];
    await copyTemplates(own, db, [pull, push]);
    assert.deepEqual((await listTemplates(db)).map((t) => t.name), ['Legs', 'Pull', 'Push']);
  });

  it('brings an exercise the trainer has since deleted, which the workout still has', async () => {
    const { own, db } = await phone();
    const custom = await createExercise(own, row);
    const draft = pushDay(custom);
    await saveTemplate(own, draft);
    await deleteExercise(own, custom);
    await copyTemplates(own, db, [draft.id]);
    const [theirs] = await listTemplates(db);
    assert.equal((await getTemplateDraft(db, theirs.id))?.exercises.length, 2);
  });

  it('starts as any workout does, and is logged for the client only', async () => {
    const { own, db } = await phone();
    const draft = pushDay('squat-barbell');
    await saveTemplate(own, draft);
    await copyTemplates(own, db, [draft.id]);
    const [theirs] = await listTemplates(db);
    const workout = await startWorkout(db, theirs.id);
    const [first] = (await getWorkoutDetail(db, workout))!.exercises[0].sets;
    await completeSet(db, first.id, { weight_kg: 40, reps: 8, seconds: null });
    await finishWorkout(db, workout);
    assert.equal((await listHistory(db)).length, 1);
    assert.equal((await listHistory(own)).length, 0);
  });
});
