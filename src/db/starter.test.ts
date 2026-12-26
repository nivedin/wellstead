/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { planFor, type Answers } from '../lib/onboarding/plan';
import { listBodyWeight } from './body-weight';
import { getSchedule } from './schedule';
import { getSettings } from './settings';
import { addStarter, saveAnswers } from './starter';
import { getTemplateDraft, listTemplates, newTemplateDraft, saveTemplate } from './templates';
import { openTestDb } from './test-db';
import { deleteWorkout, finishWorkout, startWorkout } from './workouts';

const TUESDAY = 2;
const plan = planFor({ goal: 'muscle', years: 'some', gear: 'gym', days: [0, 1, 3, 4] }, TUESDAY);

describe('the starter', () => {
  it('gives someone with nothing their plan, every exercise in the library, its weights left to them', async () => {
    const db = await openTestDb();
    await addStarter(db, plan);

    const templates = await listTemplates(db);
    assert.deepEqual(templates.map((t) => t.name).sort(), ['Lower Body', 'Upper Body']);
    for (const { id, name } of templates) {
      const draft = (await getTemplateDraft(db, id))!;
      assert.equal(draft.exercises.length, plan.templates.find((t) => t.name === name)!.exercises.length);
      for (const exercise of draft.exercises) {
        assert.deepEqual(
          exercise.sets.map((set) => [set.tag, set.weight_kg, set.reps, set.seconds]),
          Array.from({ length: 3 }, () => ['normal', null, 10, null]),
        );
      }
    }
    // Upper today, a Tuesday, then in turn on Thursday, Friday and Monday.
    const named = new Map(templates.map((t) => [t.id, t.name]));
    assert.deepEqual(
      [...(await getSchedule(db))].map(([day, id]) => [day, named.get(id!)]).sort(),
      [
        [1, 'Lower Body'],
        [2, 'Upper Body'],
        [4, 'Lower Body'],
        [5, 'Upper Body'],
      ],
    );
  });

  it('holds what’s held for its seconds', async () => {
    const db = await openTestDb();
    await addStarter(db, planFor({ goal: null, years: null, gear: 'none', days: [0] }, 1));
    const [{ id }] = await listTemplates(db);
    const sets = (await getTemplateDraft(db, id))!.exercises.at(-1)!.sets;
    assert.deepEqual(sets.map((set) => [set.reps, set.seconds]), [
      [null, 30],
      [null, 30],
    ]);
  });

  it('leaves anyone with a template or a workout alone', async () => {
    const withTemplate = await openTestDb();
    await saveTemplate(withTemplate, { ...newTemplateDraft(), name: 'Mine' });
    await addStarter(withTemplate, plan);
    assert.deepEqual((await listTemplates(withTemplate)).map((t) => t.name), ['Mine']);
    assert.equal((await getSchedule(withTemplate)).size, 0);

    const withWorkout = await openTestDb();
    await finishWorkout(withWorkout, await startWorkout(withWorkout));
    await addStarter(withWorkout, plan);
    assert.equal((await listTemplates(withWorkout)).length, 0);

    // A deleted one doesn't count.
    const deleted = await openTestDb();
    await deleteWorkout(deleted, await startWorkout(deleted));
    await addStarter(deleted, plan);
    assert.equal((await listTemplates(deleted)).length, 2);
  });

  it('gives it once', async () => {
    const db = await openTestDb();
    await addStarter(db, plan);
    await addStarter(db, plan);
    assert.equal((await listTemplates(db)).length, 2);
  });
});

describe('what onboarding was told', () => {
  const skipped: Answers = { name: ' ', goal: null, years: null, gear: null, days: null, kg: null, cm: null, grams: null, asks: '' };

  it('is kept', async () => {
    const db = await openTestDb();
    await saveAnswers(db, { name: ' Sam ', goal: 'lean', years: 'long', gear: 'dumbbells', days: [2], kg: 78.4, cm: 178, grams: 155, asks: '21:30' });
    const settings = await getSettings(db);
    assert.deepEqual(
      [settings.name, settings.training_goal, settings.protein_goal, settings.protein_reminder],
      ['Sam', 'lean', 155, '21:30'],
    );
    assert.deepEqual((await listBodyWeight(db)).map((w) => w.kg), [78.4]);
    assert.deepEqual([...(await getSchedule(db)).keys()], [3]);
  });

  it('leaves everything skipped as it was, and still makes a plan', async () => {
    const db = await openTestDb();
    await saveAnswers(db, skipped);
    const settings = await getSettings(db);
    assert.deepEqual([settings.name, settings.training_goal, settings.protein_goal, settings.protein_reminder], ['', 'muscle', 0, '']);
    assert.equal((await listBodyWeight(db)).length, 0);
    assert.deepEqual((await listTemplates(db)).map((t) => t.name), ['Full Body']);
    assert.equal((await getSchedule(db)).size, 3);
  });
});
