/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { startOfDay } from '../lib/days';
import { daysFor, firstToday, planFor, type Answers } from '../lib/onboarding/plan';
import { FIRST_WORKOUT, toDo } from '../lib/today';
import { upNext } from '../lib/up-next';
import { listBodyWeight } from './body-weight';
import { countHealthChanges, startHealthWrite } from './health-write';
import { getMuscleLog, getTemplateExercises, getTemplateWork } from './recommend';
import { getSchedule } from './schedule';
import { getSettings } from './settings';
import { addStarter, hasNone, saveAnswers } from './starter';
import { getTemplateDraft, lastDoneByTemplate, listTemplates, newTemplateDraft, saveTemplate } from './templates';
import { openTestDb } from './test-db';
import { deleteWorkout, finishWorkout, getLastWorkout, startWorkout } from './workouts';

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

  it('has each workout of a week they chose once, on every day they gave it', async () => {
    const db = await openTestDb();
    const week = ['Leg Day', null, 'Push Day', null, 'Leg Day', null, 'Upper Body'] as const;
    await saveAnswers(db, { name: '', goal: null, years: 'some', gear: 'gym', days: [0, 2, 4, 6], week, kg: null, known: false, cm: null, grams: null, tells: null });
    const templates = await listTemplates(db);
    assert.deepEqual(templates.map((t) => t.name).sort(), ['Leg Day', 'Push Day', 'Upper Body']);
    const named = new Map(templates.map((t) => [t.id, t.name]));
    assert.deepEqual(
      [...(await getSchedule(db))].map(([day, id]) => [day, named.get(id!)]).sort(),
      [
        [0, 'Upper Body'],
        [1, 'Leg Day'],
        [3, 'Push Day'],
        [5, 'Leg Day'],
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

describe('what Today opens with', () => {
  const answers = { name: '', kg: null, known: false, cm: null, grams: null, tells: null };

  /** What Today works out once the answers are kept, and what was known of it before. */
  const both = async (told: Answers) => {
    const db = await openTestDb();
    assert.equal(await hasNone(db), true);
    await saveAnswers(db, told);
    const { training_goal: goal, today_choice: choice } = await getSettings(db);
    const inputs = {
      goal,
      choice,
      templates: await listTemplates(db),
      lastDone: await lastDoneByTemplate(db),
      schedule: await getSchedule(db),
      log: await getMuscleLog(db, 0),
      work: await getTemplateWork(db),
      last: await getLastWorkout(db),
    };
    const { template } = upNext(inputs, Date.now(), startOfDay(Date.now()))!;
    const exercises = (await getTemplateExercises(db, template!.id)).map(({ name, muscle, sets }) => ({ name, muscle, sets }));
    const kept = { state: 'first', name: template!.name, reason: FIRST_WORKOUT, ...toDo(exercises, null) };
    return [firstToday(planFor({ ...told, days: daysFor(told) }, new Date().getDay())), kept] as const;
  };

  it('is known before the plan is kept, whatever was answered', async () => {
    for (const goal of [null, 'strength'] as const)
      for (const years of [null, 'long'] as const)
        for (const gear of [null, 'dumbbells', 'none'] as const)
          for (const days of [null, [1], [0, 3, 5, 6]]) {
            for (const week of [null, ['Pull Day', 'Leg Day', null, 'Full Body', null, 'Push Day', 'Pull Day'] as const]) {
              const [before, kept] = await both({ ...answers, goal, years, gear, days, week });
              assert.deepEqual(before, kept);
            }
          }
  });

  it('is, on any day', async () => {
    try {
      for (let day = 0; day < 7; day++) {
        mock.timers.enable({ apis: ['Date'], now: new Date(2027, 0, 4 + day, 9) });
        for (const days of [[0, 2, 4], [1, 3, 4, 6], [0, 1, 2, 4, 5]]) {
          const [before, kept] = await both({ ...answers, goal: 'muscle', years: 'some', gear: 'gym', days });
          assert.deepEqual(before, kept);
        }
        mock.timers.reset();
      }
    } finally {
      mock.timers.reset();
    }
  });
});

describe('what onboarding was told', () => {
  const skipped: Answers = { name: ' ', goal: null, years: null, gear: null, days: null, kg: null, known: false, cm: null, grams: null, tells: null };

  it('is kept', async () => {
    const db = await openTestDb();
    await saveAnswers(db, { name: ' Sam ', goal: 'lean', years: 'long', gear: 'dumbbells', days: [2], kg: 78.4, known: false, cm: 178, grams: 155, tells: { rest: false, tomorrow: '20:45', protein: '21:30' } });
    const settings = await getSettings(db);
    assert.deepEqual(
      [settings.name, settings.training_goal, settings.protein_goal, settings.rest_alerts, settings.evening_reminder, settings.protein_reminder],
      ['Sam', 'lean', 155, false, '20:45', '21:30'],
    );
    assert.deepEqual((await listBodyWeight(db)).map((w) => w.kg), [78.4]);
    assert.deepEqual([...(await getSchedule(db)).keys()], [3]);
  });

  it('leaves everything skipped as it was, and still makes a plan', async () => {
    const db = await openTestDb();
    await saveAnswers(db, skipped);
    const settings = await getSettings(db);
    assert.deepEqual([settings.name, settings.training_goal, settings.protein_goal], ['', 'muscle', 0]);
    assert.deepEqual([settings.rest_alerts, settings.evening_reminder, settings.protein_reminder], [true, '21:00', '']);
    assert.equal((await listBodyWeight(db)).length, 0);
    assert.deepEqual((await listTemplates(db)).map((t) => t.name), ['Full Body']);
    assert.equal((await getSchedule(db)).size, 3);
  });

  it('turns off whatever wasn’t wanted', async () => {
    const db = await openTestDb();
    await saveAnswers(db, { ...skipped, tells: { rest: true, tomorrow: '', protein: '' } });
    const settings = await getSettings(db);
    assert.deepEqual([settings.rest_alerts, settings.alarms_due, settings.evening_reminder, settings.protein_reminder], [true, true, '', '']);
  });

  it('gives Health the weight, unless it’s from there', async () => {
    for (const known of [false, true]) {
      const db = await openTestDb();
      await startHealthWrite(db);
      await saveAnswers(db, { ...skipped, kg: 78.4, known });
      assert.equal((await listBodyWeight(db)).length, 1);
      assert.equal(await countHealthChanges(db), known ? 0 : 1);
    }
  });
});
