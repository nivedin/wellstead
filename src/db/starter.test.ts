/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { startOfDay } from '../lib/days';
import { getSchedule } from './schedule';
import { addStarter, STARTER } from './starter';
import { getTemplateDraft, listTemplates, newTemplateDraft, saveTemplate } from './templates';
import { openTestDb } from './test-db';
import { deleteWorkout, finishWorkout, startWorkout } from './workouts';

// A Tuesday.
const today = startOfDay(new Date(2026, 11, 15, 12).getTime());

describe('the starter', () => {
  it('gives someone with nothing a Full Body template, planned today and every other day', async () => {
    const db = await openTestDb();
    await addStarter(db, today);

    const [template] = await listTemplates(db);
    assert.equal(template.name, 'Full Body');
    const draft = (await getTemplateDraft(db, template.id))!;
    // Every exercise is in the library.
    assert.equal(draft.exercises.length, STARTER.exercises.length);
    for (const exercise of draft.exercises) {
      assert.deepEqual(
        exercise.sets.map((set) => [set.tag, set.weight_kg, set.reps]),
        Array.from({ length: 3 }, () => ['normal', null, 10]),
      );
    }
    // Tuesday, Thursday and Saturday.
    assert.deepEqual(
      [...(await getSchedule(db))].sort(),
      [
        [2, template.id],
        [4, template.id],
        [6, template.id],
      ],
    );
  });

  it('wraps past the week’s end', async () => {
    const db = await openTestDb();
    // A Saturday: Saturday, Monday and Wednesday.
    await addStarter(db, startOfDay(new Date(2026, 11, 19, 12).getTime()));
    assert.deepEqual([...(await getSchedule(db)).keys()].sort(), [1, 3, 6]);
  });

  it('leaves anyone with a template or a workout alone', async () => {
    const withTemplate = await openTestDb();
    await saveTemplate(withTemplate, { ...newTemplateDraft(), name: 'Mine' });
    await addStarter(withTemplate, today);
    assert.deepEqual(
      (await listTemplates(withTemplate)).map((t) => t.name),
      ['Mine'],
    );
    assert.equal((await getSchedule(withTemplate)).size, 0);

    const withWorkout = await openTestDb();
    await finishWorkout(withWorkout, await startWorkout(withWorkout));
    await addStarter(withWorkout, today);
    assert.equal((await listTemplates(withWorkout)).length, 0);

    // A deleted one doesn't count.
    const deleted = await openTestDb();
    await deleteWorkout(deleted, await startWorkout(deleted));
    await addStarter(deleted, today);
    assert.equal((await listTemplates(deleted)).length, 1);
  });

  it('gives it once', async () => {
    const db = await openTestDb();
    await addStarter(db, today);
    await addStarter(db, today);
    assert.equal((await listTemplates(db)).length, 1);
  });
});
