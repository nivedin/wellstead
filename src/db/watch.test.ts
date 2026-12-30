/// <reference types="node" />
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { describe, it } from 'node:test';
import { deflateRawSync } from 'node:zlib';

import { startOfDay } from '../lib/days';
import { readWatchHeart, readWatchWorkout, WATCH_VERSION, watchWorkout, type WatchWorkout } from '../lib/watch-sync';
import { applyWatchHeart, getWorkoutHeart } from './heart';
import { listExercises, updateExercise } from './exercises';
import { newId } from './id';
import { newTemplateDraft, saveTemplate } from './templates';
import { openTestDb } from './test-db';
import type { Db } from './types';
import { applyWatchWorkout, getWatchPlan, getWatchWorkout } from './watch';
import {
  completeSet,
  deleteWorkout,
  finishWorkout,
  getActiveWorkout,
  getWorkoutDetail,
  listHistory,
  listTrainingLog,
  startWorkout,
  updateSet,
} from './workouts';

const colors = { fill: '#8C1D40', text: '#E0607E', up_next: { template_id: 't', reason: 'Chest recovered' } };

async function benchId(db: Db) {
  return (await listExercises(db)).find((e) => e.name === 'Bench Press (Barbell)')!.id;
}

async function template(db: Db) {
  const draft = newTemplateDraft();
  draft.name = 'Push';
  draft.exercises = [
    {
      id: newId(),
      exercise_id: await benchId(db),
      superset_id: null,
      rest_seconds: 120,
      notes: '',
      sets: [{ id: newId(), tag: 'normal', weight_kg: 60, reps: 8, seconds: null }],
    },
  ];
  await saveTemplate(db, draft);
  return draft.id;
}

/** A workout as the watch would send it: two sets of bench, the first done. */
async function fromWatch(db: Db, over: Partial<WatchWorkout> = {}): Promise<WatchWorkout> {
  return {
    id: newId(),
    template_id: null,
    name: 'Watch Push',
    started_at: 1000,
    ended_at: null,
    rest_ends_at: null,
    rest_seconds: null,
    updated_at: 2000,
    exercises: [
      {
        id: newId(),
        exercise_id: await benchId(db),
        name: 'Bench Press (Barbell)',
        kind: 'weight_reps',
        superset_id: null,
        rest_seconds: 90,
        step: 2.5,
        target: null,
        sets: [
          {
            id: newId(),
            tag: 'normal',
            weight_kg: 60,
            reps: 8,
            seconds: null,
            completed_at: 1500,
            updated_at: 1500,
            previous: null,
          },
          {
            id: newId(),
            tag: 'normal',
            weight_kg: 60,
            reps: 8,
            seconds: null,
            completed_at: null,
            updated_at: 1000,
            previous: null,
          },
        ],
      },
    ],
    ...over,
  };
}

const firstSet = (doc: WatchWorkout) => doc.exercises[0].sets[0];

describe('getWatchPlan', () => {
  it('sends each template ready to start', async () => {
    const db = await openTestDb();
    const id = await template(db);
    const { unit, fill, text, up_next, templates } = await getWatchPlan(db, colors, Date.now());

    assert.equal(unit, 'kg');
    assert.equal(fill, '#8C1D40');
    assert.equal(text, '#E0607E');
    assert.equal(up_next?.reason, 'Chest recovered');
    assert.equal(templates[0].id, id);
    assert.equal(templates[0].name, 'Push');
    assert.equal(templates[0].body, 'chest');
    const [bench] = templates[0].exercises;
    assert.equal(bench.name, 'Bench Press (Barbell)');
    assert.equal(bench.rest_seconds, 120);
    assert.equal(bench.step, 2.5);
    assert.deepEqual(bench.sets, [{ tag: 'normal', weight_kg: 60, reps: 8, seconds: null, previous: null }]);
  });

  it("sends an exercise's own unit, with its step in that unit", async () => {
    const db = await openTestDb();
    await template(db);
    assert.equal((await getWatchPlan(db, colors, Date.now())).templates[0].exercises[0].unit, null);

    await updateExercise(db, await benchId(db), { unit: 'lb' });
    const { unit, templates } = await getWatchPlan(db, colors, Date.now());
    assert.equal(unit, 'kg');
    assert.equal(templates[0].exercises[0].unit, 'lb');
    assert.equal(templates[0].exercises[0].step, 5);
  });

  it('works out a target from past workouts', async () => {
    const db = await openTestDb();
    const id = await template(db);
    const workout = await startWorkout(db, id);
    const detail = await getWorkoutDetail(db, workout);
    await completeSet(db, detail!.exercises[0].sets[0].id);
    await finishWorkout(db, workout);

    const { templates } = await getWatchPlan(db, colors, Date.now());
    assert.equal(typeof templates[0].exercises[0].target?.why, 'string');
    assert.deepEqual(templates[0].exercises[0].sets[0].previous, { weight_kg: 60, reps: 8, seconds: null });
  });

  it('starts a template where the phone would: from last time, not the values saved in it', async () => {
    const db = await openTestDb();
    const id = await template(db);
    const workout = await startWorkout(db, id);
    const [set] = (await getWorkoutDetail(db, workout))!.exercises[0].sets;
    await updateSet(db, set.id, { weight_kg: 70, reps: 6 });
    await completeSet(db, set.id);
    await finishWorkout(db, workout);

    const [bench] = (await getWatchPlan(db, colors, Date.now())).templates[0].exercises;
    assert.deepEqual([bench.sets[0].weight_kg, bench.sets[0].reps], [70, 6]);
    const again = (await getWorkoutDetail(db, await startWorkout(db, id)))!.exercises[0].sets[0];
    assert.deepEqual([again.weight_kg, again.reps], [70, 6]);
  });

  it('leaves deleted templates behind', async () => {
    const db = await openTestDb();
    const id = await template(db);
    await db.runAsync('UPDATE template SET deleted_at = 1 WHERE id = ?', id);
    assert.deepEqual((await getWatchPlan(db, colors, Date.now())).templates, []);
  });
});

describe('the history in a watch plan', () => {
  it('sends finished workouts with their sets, newest first', async () => {
    const db = await openTestDb();
    await applyWatchWorkout(db, await fromWatch(db, { name: 'Older', started_at: 1000, ended_at: 1800 }));
    await applyWatchWorkout(db, await fromWatch(db, { name: 'Newer', started_at: 5000, ended_at: 5800 }));

    const { history } = await getWatchPlan(db, colors, Date.now());

    assert.deepEqual(
      history.map((w) => w.name),
      ['Newer', 'Older'],
    );
    assert.equal(history[0].ended_at, 5800);
    assert.equal(history[0].volume_kg, 480);
    assert.equal(history[0].body, 'chest');
    const [bench] = history[0].exercises;
    assert.equal(bench.name, 'Bench Press (Barbell)');
    assert.deepEqual(
      bench.sets.map(({ tag, weight_kg, reps, seconds }) => ({ tag, weight_kg, reps, seconds })),
      [{ tag: 'normal', weight_kg: 60, reps: 8, seconds: null }],
    );
  });

  it('sends what the watch needs to start a workout again', async () => {
    const db = await openTestDb();
    await applyWatchWorkout(db, await fromWatch(db, { template_id: null, started_at: 1000, ended_at: 1800 }));

    const [entry] = (await getWatchPlan(db, colors, Date.now())).history;
    const [bench] = entry.exercises;

    assert.equal(entry.template_id, null);
    assert.equal(bench.exercise_id, await benchId(db));
    assert.equal(bench.kind, 'weight_reps');
    assert.equal(bench.step, 2.5);
    assert.ok(bench.rest_seconds > 0);
    assert.deepEqual(bench.sets[0].previous, { weight_kg: 60, reps: 8, seconds: null });
  });

  it('leaves out a workout still running', async () => {
    const db = await openTestDb();
    await startWorkout(db);
    assert.deepEqual((await getWatchPlan(db, colors, Date.now())).history, []);
  });

  it('takes in a workout whose template or exercise has since gone', async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db, { template_id: 'gone', ended_at: 3000 });
    doc.exercises.push({ ...doc.exercises[0], id: newId(), exercise_id: 'gone', sets: doc.exercises[0].sets.map((s) => ({ ...s, id: newId() })) });
    assert.equal(await applyWatchWorkout(db, doc), true);
    const saved = await getWorkoutDetail(db, doc.id);
    assert.equal(saved?.template_id, null);
    assert.equal(saved?.exercises.length, 1);
  });

  it('tells the watch which of its workouts it can let go of', async () => {
    const db = await openTestDb();
    const kept = await fromWatch(db, { name: 'Kept', started_at: 1000, ended_at: 1800 });
    const removed = await fromWatch(db, { name: 'Removed', started_at: 2000, ended_at: 2800 });
    await applyWatchWorkout(db, kept);
    await applyWatchWorkout(db, removed);
    await deleteWorkout(db, removed.id);
    const running = await startWorkout(db);

    const plan = await getWatchPlan(db, colors, Date.now());

    assert.deepEqual(
      plan.history.map((w) => w.id),
      [kept.id],
    );
    assert.deepEqual(plan.taken_in, [removed.id, kept.id]);
    assert.ok(!plan.taken_in.includes(running));
  });

  it('keeps the latest 20', async () => {
    const db = await openTestDb();
    for (let i = 0; i < 22; i++) {
      await applyWatchWorkout(db, await fromWatch(db, { started_at: 1000 + i, ended_at: 2000 + i }));
    }
    assert.equal((await getWatchPlan(db, colors, Date.now())).history.length, 20);
  });
});

describe('a planned workout in a watch plan', () => {
  it("sends its exercises with last time's sets", async () => {
    const db = await openTestDb();
    await applyWatchWorkout(db, await fromWatch(db, { started_at: 1000, ended_at: 1800 }));
    const bench = await benchId(db);

    const { up_next } = await getWatchPlan(
      db,
      {
        ...colors,
        up_next: {
          template_id: null,
          reason: 'Chest 4 of 12 sets this week',
          planned: {
            name: 'Chest',
            exercise_ids: [bench],
            exercise_names: 'Bench Press (Barbell)',
            muscles: ['chest'],
          },
        },
      },
      Date.now(),
    );

    assert.equal(up_next?.template_id, null);
    assert.equal(up_next?.planned?.name, 'Chest');
    assert.equal(up_next?.planned?.body, 'chest');
    const [exercise] = up_next!.planned!.exercises;
    assert.equal(exercise.exercise_id, bench);
    assert.deepEqual(exercise.sets, [
      { tag: 'normal', weight_kg: 60, reps: 8, seconds: null, previous: { weight_kg: 60, reps: 8, seconds: null } },
    ]);
  });
});

describe('getWatchWorkout', () => {
  it('sends the running workout with last time and the target', async () => {
    const db = await openTestDb();
    const id = await template(db);
    const first = await startWorkout(db, id);
    await completeSet(db, (await getWorkoutDetail(db, first))!.exercises[0].sets[0].id);
    await finishWorkout(db, first);

    const workout = await startWorkout(db, id);
    const doc = await getWatchWorkout(db, workout);

    assert.equal(doc?.exercises[0].rest_seconds, 120);
    assert.deepEqual(doc?.exercises[0].sets[0].previous, { weight_kg: 60, reps: 8, seconds: null });
    assert.equal(typeof doc?.exercises[0].target?.why, 'string');
  });

  it("follows an exercise's unit when it changes mid-workout", async () => {
    const db = await openTestDb();
    const workout = await startWorkout(db, await template(db));
    assert.equal((await getWatchWorkout(db, workout))?.exercises[0].step, 2.5);

    await updateExercise(db, await benchId(db), { unit: 'lb' });
    const doc = await getWatchWorkout(db, workout);
    assert.equal(doc?.unit, 'kg');
    assert.equal(doc?.exercises[0].unit, 'lb');
    assert.equal(doc?.exercises[0].step, 5);
  });
});

describe('applyWatchWorkout', () => {
  it('shows a workout running on the watch as the active one, with the same ids', async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db);

    assert.equal(await applyWatchWorkout(db, doc), false);

    const active = await getActiveWorkout(db);
    assert.equal(active?.id, doc.id);
    const detail = await getWorkoutDetail(db, doc.id);
    assert.equal(detail!.exercises[0].id, doc.exercises[0].id);
    assert.deepEqual(
      detail!.exercises[0].sets.map((s) => s.id),
      doc.exercises[0].sets.map((s) => s.id),
    );
  });

  it('changes nothing when the same update comes twice', async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db);
    await applyWatchWorkout(db, doc);
    const before = await getWorkoutDetail(db, doc.id);
    await applyWatchWorkout(db, doc);
    assert.deepEqual(await getWorkoutDetail(db, doc.id), before);
  });

  it('keeps the newest edit of each set', async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db);
    await applyWatchWorkout(db, doc);

    // Edited on the phone, after the watch's copy of the first set.
    await updateSet(db, firstSet(doc).id, { reps: 12 });
    const [first, second] = doc.exercises[0].sets;
    doc.exercises[0].sets = [
      { ...first, reps: 3 },
      { ...second, reps: 5, completed_at: 3000, updated_at: Date.now() + 1000 },
    ];
    await applyWatchWorkout(db, doc);

    const sets = (await getWorkoutDetail(db, doc.id))!.exercises[0].sets;
    assert.equal(sets[0].reps, 12);
    assert.equal(sets[1].reps, 5);
    assert.equal(sets[1].completed_at, 3000);
  });

  it('takes on a rest started on the watch', async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db);
    await applyWatchWorkout(db, doc);
    await applyWatchWorkout(db, { ...doc, rest_ends_at: 9000, rest_seconds: 90, updated_at: 3000 });

    const active = await getActiveWorkout(db);
    assert.equal(active?.rest_ends_at, 9000);
    assert.equal(active?.rest_seconds, 90);
  });

  it('saves a workout finished away from the phone with only its done sets', async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db, { ended_at: 1800 });

    assert.equal(await applyWatchWorkout(db, doc), true);

    assert.equal(await getActiveWorkout(db), null);
    const detail = await getWorkoutDetail(db, doc.id);
    assert.equal(detail?.ended_at, 1800);
    assert.equal(detail?.exercises[0].sets.length, 1);
    assert.equal((await listTrainingLog(db)).length, 1);
  });

  it('puts a workout finished on the watch in History', async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db, { ended_at: 1800 });

    await applyWatchWorkout(db, doc);

    const [entry] = await listHistory(db);
    assert.equal(entry.id, doc.id);
    assert.equal(entry.name, 'Watch Push');
    assert.equal(entry.set_count, 1);
    assert.equal(entry.volume_kg, 480);
    assert.deepEqual(entry.exercises, [{ name: 'Bench Press (Barbell)', muscle: 'chest', set_count: 1 }]);
  });

  it('puts a shared workout finished on the watch in History', async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db);
    await applyWatchWorkout(db, doc);
    await applyWatchWorkout(db, { ...doc, ended_at: 1800, updated_at: 3000 });

    assert.deepEqual(
      (await listHistory(db)).map((w) => w.id),
      [doc.id],
    );
  });

  it('drops an exercise with nothing done from a finished workout', async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db, { ended_at: 1800 });
    doc.exercises[0].sets[0].completed_at = null;

    await applyWatchWorkout(db, doc);

    assert.deepEqual((await getWorkoutDetail(db, doc.id))?.exercises, []);
  });

  it('never merges into a different workout on the phone', async () => {
    const db = await openTestDb();
    const phone = await startWorkout(db);
    const doc = await fromWatch(db);

    assert.equal(await applyWatchWorkout(db, doc), false);
    assert.equal((await getActiveWorkout(db))?.id, phone);
    assert.equal(await getWorkoutDetail(db, doc.id), null);

    assert.equal(await applyWatchWorkout(db, { ...doc, ended_at: 1800 }), true);
    assert.equal((await getActiveWorkout(db))?.id, phone);
    assert.equal((await getWorkoutDetail(db, doc.id))?.ended_at, 1800);
    assert.equal((await getWorkoutDetail(db, phone))?.ended_at, null);
  });

  it('finishes the shared workout when the watch does, dropping unchecked sets', async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db);
    await applyWatchWorkout(db, doc);

    assert.equal(await applyWatchWorkout(db, { ...doc, ended_at: 1800, updated_at: 3000 }), true);

    assert.equal(await getActiveWorkout(db), null);
    const detail = await getWorkoutDetail(db, doc.id);
    assert.equal(detail?.ended_at, 1800);
    assert.equal(detail?.exercises[0].sets.length, 1);
  });

  it('keeps the end time of a workout the phone finished first', async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db);
    await applyWatchWorkout(db, doc);
    await finishWorkout(db, doc.id);
    const ended = (await getWorkoutDetail(db, doc.id))?.ended_at;

    assert.equal(await applyWatchWorkout(db, { ...doc, ended_at: 1800, updated_at: 3000 }), true);

    assert.equal((await getWorkoutDetail(db, doc.id))?.ended_at, ended);
  });

  it('discards the shared workout when the watch does', async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db);
    await applyWatchWorkout(db, doc);

    assert.equal(await applyWatchWorkout(db, { ...doc, discarded: true }), true);

    assert.equal(await getActiveWorkout(db), null);
    assert.equal(await getWorkoutDetail(db, doc.id), null);
  });

  it('forgets a discard of something never seen', async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db, { discarded: true });
    assert.equal(await applyWatchWorkout(db, doc), true);
    assert.equal(await getWorkoutDetail(db, doc.id), null);
  });

  it("doesn't delete a finished workout for a late discard", async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db, { ended_at: 1800 });
    await applyWatchWorkout(db, doc);
    await applyWatchWorkout(db, { ...doc, ended_at: null, discarded: true });
    assert.equal((await getWorkoutDetail(db, doc.id))?.ended_at, 1800);
  });

  it("doesn't bring back a workout deleted on the phone", async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db);
    await applyWatchWorkout(db, doc);
    await deleteWorkout(db, doc.id);

    assert.equal(await applyWatchWorkout(db, doc), true);

    assert.equal(await getActiveWorkout(db), null);
  });

  it('settles when the phone sends back what it took in', async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db);
    await applyWatchWorkout(db, doc);
    const detail = await getWorkoutDetail(db, doc.id);

    const echo = watchWorkout(detail!, new Map(), new Map(), 90, 'kg');
    await applyWatchWorkout(db, echo);

    assert.deepEqual(await getWorkoutDetail(db, doc.id), detail);
  });
});

describe('what the two apps agree on', () => {
  it('numbers the plan and the workout, and dates the plan', async () => {
    const db = await openTestDb();
    const now = new Date(2026, 10, 6, 12).getTime();
    const plan = await getWatchPlan(db, colors, now);
    assert.equal(plan.v, WATCH_VERSION);
    assert.equal(plan.day, startOfDay(now));

    const id = await startWorkout(db, null);
    const workout = await getWatchWorkout(db, id);
    assert.equal(workout?.v, WATCH_VERSION);
    assert.equal(workout?.unit, 'kg');
  });

  it('takes in a workout from a watch that sends its unit and version', async () => {
    const db = await openTestDb();
    const doc = await fromWatch(db, { v: WATCH_VERSION, unit: 'lb', ended_at: 3000 });
    assert.equal(await applyWatchWorkout(db, doc), true);
    assert.equal((await listHistory(db)).length, 1);
  });

  /**
   * Both watch apps' tests read this file, `LogicTest.kt` and `LogicTests.swift`, so a change to what
   * the phone sends that a watch can't read fails there. Ids are random, so each is swapped for its
   * place in the file.
   */
  it('writes what the phone sends for the watch app to be tested against', async () => {
    const zone = process.env.TZ;
    process.env.TZ = 'UTC';
    try {
      const db = await openTestDb();
      const templateId = await template(db);
      const done = await fromWatch(db, { template_id: templateId, name: 'Push', started_at: 1000, ended_at: 3000 });
      await applyWatchWorkout(db, done);
      const now = Date.UTC(2026, 10, 6, 12);
      const plan = await getWatchPlan(db, { ...colors, up_next: { template_id: templateId, reason: 'Chest recovered' } }, now);

      const running = await fromWatch(db, { template_id: templateId, name: 'Push', started_at: now, updated_at: now + 2000 });
      await applyWatchWorkout(db, running);
      const workout = await getWatchWorkout(db, running.id);
      assert.ok(workout);

      const ids = new Map<string, string>();
      const text = JSON.stringify({ plan, workout }, null, 2).replace(
        /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,
        (id) => ids.get(id) ?? ids.set(id, `id-${ids.size + 1}`).get(id)!,
      );
      const file = 'fixtures/watch-sync/phone.json';
      if (!existsSync(file) || readFileSync(file, 'utf8') !== `${text}\n`) {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, `${text}\n`);
      }
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  /**
   * What a watch writes, by hand: both watch apps write this file back key for key, and here the phone
   * takes it in. It has every kind of set, help from a machine, nulls, and the keys only a watch sends.
   */
  it("takes in the watches' own workout", async () => {
    const db = await openTestDb();
    const doc = readWatchWorkout(readFileSync('fixtures/watch-sync/watch-workout.json', 'utf8'));
    assert.ok(doc);

    assert.equal(await applyWatchWorkout(db, doc), false);

    const active = await getActiveWorkout(db);
    assert.equal(active?.id, doc.id);
    const detail = await getWorkoutDetail(db, doc.id);
    assert.deepEqual(
      detail?.exercises.map((e) => [e.exercise_id, e.sets.map((s) => s.tag)]),
      [
        ['bench-press-barbell', ['warmup', 'normal', 'drop', 'failure']],
        ['pull-up-assisted', ['normal', 'normal']],
        ['plank', ['normal', 'normal']],
      ],
    );
    assert.equal(detail?.exercises[1].sets[0].weight_kg, -22.6796185);
    assert.equal(detail?.exercises[0].sets[2].weight_kg, null);
    assert.equal(detail?.exercises[0].superset_id, detail?.exercises[1].superset_id);
    assert.equal(detail?.rest_ends_at, doc.rest_ends_at);

    assert.equal(await applyWatchWorkout(db, { ...doc, ended_at: doc.updated_at + 1000 }), true);
    assert.equal(await getActiveWorkout(db), null);
    // Only what was done is kept.
    const saved = await getWorkoutDetail(db, doc.id);
    assert.deepEqual(
      saved?.exercises.map((e) => e.sets.length),
      [2, 1],
    );
  });

  /**
   * An Apple Watch gets the plan in an application context, which has no documented size limit;
   * messages fail past about 64 KB. A heavy user's plan, compressed as the phone sends it, has to
   * stay well under that.
   */
  it('keeps a heavy plan small enough to send to an Apple Watch', async () => {
    const db = await openTestDb();
    const lifts = (await listExercises(db)).filter((e) => e.kind === 'weight_reps').slice(0, 40);
    const sets = (weight: number) =>
      Array.from({ length: 5 }, (_, i) => ({ id: newId(), tag: 'normal' as const, weight_kg: weight + i * 2.5, reps: 8, seconds: null }));
    for (let t = 0; t < 30; t++) {
      const draft = newTemplateDraft();
      draft.name = `Template ${t + 1}`;
      draft.exercises = Array.from({ length: 8 }, (_, e) => ({
        id: newId(),
        exercise_id: lifts[(t + e * 5) % lifts.length].id,
        superset_id: null,
        rest_seconds: 120,
        notes: '',
        sets: sets(40 + e),
      }));
      await saveTemplate(db, draft);
    }
    const day = 24 * 60 * 60 * 1000;
    const now = Date.UTC(2026, 10, 6, 12);
    for (let w = 0; w < 20; w++) {
      const started = now - (w + 1) * day;
      const doc = await fromWatch(db, { name: `Workout ${w + 1}`, started_at: started, ended_at: started + 3_600_000, updated_at: started + 3_600_000 });
      doc.exercises = Array.from({ length: 8 }, (_, e) => ({
        ...doc.exercises[0],
        id: newId(),
        exercise_id: lifts[(w * 3 + e) % lifts.length].id,
        sets: sets(50 + e).map((set, i) => ({ ...set, completed_at: started + i * 60_000, updated_at: started + i * 60_000, previous: null })),
      }));
      await applyWatchWorkout(db, doc);
    }
    const planned = { name: 'Chest', exercise_ids: lifts.slice(0, 8).map((e) => e.id), exercise_names: '', muscles: [] };

    const plan = await getWatchPlan(db, { ...colors, up_next: { template_id: null, reason: 'Chest recovered', planned } }, now);
    assert.equal(plan.templates.length, 30);
    assert.equal(plan.history.length, 20);
    assert.equal(plan.up_next?.planned?.exercises.length, 8);

    const text = JSON.stringify(plan);
    // Raw deflate, as `NSData.compressed(using: .zlib)` writes it.
    const sent = deflateRawSync(text).length;
    assert.ok(sent < 48 * 1024, `${text.length} bytes of plan compress to ${sent}, past the 48 KB budget`);
  });

  /**
   * Written by hand: heart rate as a watch hands it over, with a reading before the workout began and
   * one out of range. The watch app's `LogicTest` reads it and writes it back key for key.
   */
  it('takes in the heart rate a watch hands over, as the watch app writes it', async () => {
    const doc = readWatchHeart(readFileSync('fixtures/watch-sync/watch-heart.json', 'utf8'));
    assert.ok(doc);
    assert.equal(doc.v, WATCH_VERSION);
    const db = await openTestDb();
    const started = Date.UTC(2026, 10, 17, 18);
    const workout = { id: doc.workout_id, started_at: started, ended_at: started + 60_000 };
    await db.runAsync(
      "INSERT INTO workout (id, name, started_at, ended_at, created_at, updated_at) VALUES (?, 'Push', ?, ?, 1, 1)",
      workout.id,
      workout.started_at,
      workout.ended_at,
    );
    assert.equal(await applyWatchHeart(db, doc), true);
    const kept = await db.getFirstAsync<{ samples: string }>('SELECT samples FROM workout_heart');
    assert.equal(JSON.parse(kept!.samples).length, doc.samples.length - 1);
    assert.deepEqual(await getWorkoutHeart(db, workout), [
      [started, 96],
      [started + 5000, 101],
      [started + 12_000, 128],
      [started + 15_000, 117],
      [started + 20_000, 112],
    ]);
  });
});
