/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import type { HeartSample } from '../lib/heart';
import { isWorkoutReviewRequest, type WorkoutReview } from '../lib/workout-review-protocol';

import { updateSetting } from './settings';
import { endAccount, syncedTables } from './sync';
import { getTemplateDraft, newTemplateDraft, saveTemplate, type TemplateDraft } from './templates';
import { openTestDb } from './test-db';
import type { Db, SetTag } from './types';
import {
  dropOrphanReviews,
  getWorkoutFacts,
  getWorkoutReview,
  keepWorkoutReview,
  saveWorkoutChanges,
  toKeep,
  undoWorkoutChanges,
} from './workout-review';
import { deleteWorkout } from './workouts';

const DAY = 86_400_000;
const NOON = new Date(2026, 11, 20, 12).getTime();
const [BENCH, INCLINE, CURL] = ['bench-press-barbell', 'incline-bench-press-dumbbell', 'bicep-curl-dumbbell'];

type TestSet = { reps: number | null; at: number | null; weight?: number | null; seconds?: number | null; tag?: SetTag };
type TestEntry = { exercise: string; sets: TestSet[]; rest?: number | null; superset?: string };

let db: Db;
let push: TemplateDraft;

const set = (tag: SetTag, reps: number) => ({ id: `${tag}-${Math.random()}`, tag, weight_kg: null, reps, seconds: null });

beforeEach(async () => {
  db = await openTestDb();
  const found = await db.getAllAsync<{ id: string }>('SELECT id FROM exercise WHERE id IN (?, ?, ?)', BENCH, INCLINE, CURL);
  assert.equal(found.length, 3);
  push = {
    ...newTemplateDraft(),
    name: 'Push A',
    exercises: [
      { id: 't-bench', exercise_id: BENCH, superset_id: null, rest_seconds: 120, notes: 'Pause', sets: [set('warmup', 10), set('normal', 8), set('normal', 8), set('drop', 12)] },
      { id: 't-incline', exercise_id: INCLINE, superset_id: null, rest_seconds: null, notes: '', sets: [set('normal', 10), set('normal', 10)] },
    ],
  };
  await saveTemplate(db, push);
});

/** A finished workout, its sets checked `at` seconds in. */
async function log(id: string, startedAt: number, minutes: number, entries: TestEntry[], templateId: string | null = push.id, name = 'Push A') {
  await db.runAsync(
    'INSERT INTO workout (id, template_id, name, notes, started_at, ended_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, 1)',
    id, templateId, name, 'My knee hurts', startedAt, startedAt + minutes * 60_000,
  );
  for (const [i, e] of entries.entries()) {
    const entry = `${id}-${i}`;
    await db.runAsync(
      'INSERT INTO workout_exercise (id, workout_id, exercise_id, position, superset_id, rest_seconds, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)',
      entry, id, e.exercise, i, e.superset ?? null, e.rest ?? null, '',
    );
    for (const [j, s] of e.sets.entries()) {
      await db.runAsync(
        'INSERT INTO workout_set (id, workout_exercise_id, position, tag, weight_kg, reps, seconds, completed_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1)',
        `${entry}-${j}`, entry, j, s.tag ?? 'normal', s.weight ?? null, s.reps, s.seconds ?? null,
        s.at === null ? null : startedAt + s.at * 1000,
      );
    }
  }
}

const bench = (weight: number, reps: number[], gap = 120): TestEntry => ({
  exercise: BENCH,
  sets: reps.map((r, i) => ({ reps: r, weight, at: 100 + i * gap })),
});
const facts = async (id: string, heart: HeartSample[] | null = null) => (await getWorkoutFacts(db, id, heart))!;

describe('getWorkoutFacts', () => {
  it('is a request the server takes, with nothing written by hand in it but names', async () => {
    await log('w', NOON, 40, [bench(80, [8, 8, 8])]);
    const { request, exercises } = await facts('w');
    assert.ok(isWorkoutReviewRequest(request));
    assert.equal(JSON.stringify(request).includes('knee'), false);
    assert.deepEqual([request.name, request.minutes, request.sets, request.volume, request.logged], ['Push A', 40, 3, 1920, 1]);
    assert.equal(request.changeable, true);
    assert.equal(exercises[0].template_exercise_id, 't-bench');
    assert.deepEqual(request.exercises[0].planned, { sets: 3, rest: 120 });
  });

  it('is one the server takes of any workout: left open for days, with more sets and longer names than it reads', async () => {
    const reps = Array(31).fill(5);
    await log('long', NOON - 3 * DAY, 8 * 24 * 60, [bench(60, reps, 200)], null, 'Endless '.repeat(30));
    await db.runAsync('UPDATE exercise SET name = ? WHERE id = ?', 'Bench '.repeat(20), BENCH);
    const long = await facts('long');
    assert.ok(isWorkoutReviewRequest(long.request));
    assert.deepEqual([long.request.exercises[0].sets.length, long.exercises[0].checked.length], [30, 30]);
    // The one after it looks back at it.
    await log('next', NOON, 40, [bench(60, [5])], null, 'Endless '.repeat(30));
    const next = await facts('next');
    assert.ok(isWorkoutReviewRequest(next.request));
    assert.equal(next.request.exercises[0].before[0].sets.length, 30);
  });

  it('tells rests from when sets were checked, less the time the set took', async () => {
    await log('w', NOON, 40, [
      { exercise: BENCH, sets: [
        { reps: 10, weight: 40, tag: 'warmup', at: 60 },
        { reps: 8, weight: 80, at: 178 }, // 118 s after the warm-up, 28 of them lifting
        { reps: 8, weight: 80, at: 328 }, // 150 s: two minutes' rest
        { reps: 8, weight: 80, at: 333 }, // checked together with the one before
        { reps: 6, weight: 80, at: 333 + 40 * 60 }, // back from a phone call
      ] },
    ]);
    const [e] = (await facts('w')).request.exercises;
    assert.deepEqual(e.sets.map((s) => s.rest), [90, 120, null, null]);
  });

  it('tells no rest in a superset, where the last check was another exercise’s', async () => {
    await log('w', NOON, 40, [
      { exercise: BENCH, superset: 's', sets: [{ reps: 8, weight: 80, at: 60 }, { reps: 8, weight: 80, at: 240 }] },
      { exercise: CURL, superset: 's', sets: [{ reps: 12, weight: 14, at: 120 }, { reps: 12, weight: 14, at: 300 }] },
    ]);
    for (const e of (await facts('w')).request.exercises) {
      assert.equal(e.superset, true);
      assert.deepEqual(e.sets.map((s) => s.rest), [null, null]);
    }
  });

  it('looks back at each exercise in any workout, and at the workout itself, newest first', async () => {
    await log('a', NOON - 14 * DAY, 50, [bench(75, [8, 8])]);
    await log('b', NOON - 7 * DAY, 45, [bench(77.5, [8, 7], 150)]);
    await log('other', NOON - 3 * DAY, 20, [bench(60, [12])], null, 'Quick');
    await log('w', NOON, 40, [bench(80, [8, 8])]);
    await log('later', NOON + DAY, 40, [bench(90, [8, 8])]);
    const { request } = await facts('w');
    assert.deepEqual(request.exercises[0].before.map((b) => [b.days, b.sets[0].weight, b.rest]), [[3, 60, null], [7, 77.5, 125], [14, 75, 90]]);
    assert.deepEqual(request.before.map((b) => [b.days, b.minutes, b.sets]), [[7, 45, 2], [14, 50, 2]]);
  });

  it('gives weights in the exercise’s own unit, and the total in the app’s', async () => {
    await updateSetting(db, 'unit', 'lb');
    await db.runAsync("UPDATE exercise SET unit = 'kg' WHERE id = ?", INCLINE);
    await log('w', NOON, 40, [bench(100, [5]), { exercise: INCLINE, sets: [{ reps: 10, weight: 30, at: 900 }] }]);
    const { request } = await facts('w');
    assert.deepEqual(request.exercises.map((e) => [e.unit, e.sets[0].weight]), [['lb', 220.5], ['kg', 30]]);
    assert.equal(request.volume, 1764);
  });

  it('holds a pulse only when heart rate is given, from the moment each set began', async () => {
    await log('w', NOON, 40, [bench(80, [8, 8, 8])]);
    // The second set is checked at 220 s and took 28: it began at 192.
    const heart: HeartSample[] = [[NOON + 60_000, 110], [NOON + 190_000, 131], [NOON + 200_000, 150]];
    const without = (await facts('w')).request;
    assert.equal(without.heart, null);
    assert.ok(without.exercises[0].sets.every((s) => s.pulse === null));
    const { request } = await facts('w', heart);
    assert.deepEqual(request.heart, { average: 130, highest: 150 });
    assert.deepEqual(request.exercises[0].sets.map((s) => s.pulse), [110, 131, null]);
    assert.ok(isWorkoutReviewRequest(request));
  });

  it('leaves out warm-ups, and what wasn’t done; nothing done is nothing to review', async () => {
    await log('w', NOON, 40, [
      { exercise: BENCH, sets: [{ reps: 8, weight: 80, at: 60 }, { reps: 8, weight: 80, at: null }] },
      { exercise: CURL, sets: [{ reps: 12, weight: 5, tag: 'warmup', at: 200 }] },
    ]);
    const { request } = await facts('w');
    assert.deepEqual(request.exercises.map((e) => [e.name, e.sets.length]), [['Bench Press (Barbell)', 1]]);
    await log('empty', NOON + DAY, 5, []);
    assert.equal(await getWorkoutFacts(db, 'empty', null), null);
    assert.equal(await getWorkoutFacts(db, 'gone', null), null);
  });

  it('can change nothing without a template, or for an exercise added on the day', async () => {
    await log('free', NOON, 40, [bench(80, [8])], null, 'Quick');
    const free = await facts('free');
    assert.equal(free.request.changeable, false);
    assert.equal(free.request.exercises[0].planned.sets, null);
    await log('w', NOON + DAY, 40, [bench(80, [8]), { exercise: CURL, sets: [{ reps: 12, weight: 14, at: 900 }] }]);
    const added = await facts('w');
    assert.equal(added.request.changeable, true);
    assert.equal(added.request.exercises[1].planned.sets, null);
    assert.equal(added.exercises[1].template_exercise_id, null);
  });
});

const review = (changes: WorkoutReview['changes']): WorkoutReview => ({
  sentences: [{ parts: [{ text: 'Bench held.', kind: 'fact' }], exercise: 0 }],
  changes,
});
const keep = (id: string, changes: WorkoutReview['changes']) =>
  keepWorkoutReview(db, id, {
    review: review(changes),
    exercises: [
      { id: BENCH, name: 'Bench', template_exercise_id: 't-bench' },
      { id: INCLINE, name: 'Incline', template_exercise_id: 't-incline' },
    ],
    from: changes.map(() => null),
    saved: [],
    heart: false,
  });

describe('changes for next time', () => {
  beforeEach(() => log('w', NOON, 40, [bench(80, [8, 8])]));

  it('sets a rest, adds a set after the working ones and takes them off the end, and leaves the rest alone', async () => {
    await keep('w', [
      { kind: 'rest', exercise: 1, to: 120 },
      { kind: 'sets', exercise: 1, to: 3 },
      { kind: 'sets', exercise: 0, to: 2 },
    ]);
    await saveWorkoutChanges(db, 'w', [0, 1, 2]);
    const [first, second] = (await getTemplateDraft(db, push.id))!.exercises;
    assert.deepEqual(first.sets.map((s) => s.tag), ['warmup', 'normal', 'normal']);
    assert.deepEqual([first.rest_seconds, first.notes], [120, 'Pause']);
    assert.deepEqual(second.sets.map((s) => [s.tag, s.reps]), Array(3).fill(['normal', 10]));
    assert.equal(second.rest_seconds, 120);
    assert.deepEqual((await getWorkoutReview(db, 'w'))?.saved, [0, 1, 2]);
  });

  it('saves only those chosen, and undo puts the template back exactly', async () => {
    await keep('w', [{ kind: 'rest', exercise: 1, to: 120 }, { kind: 'sets', exercise: 0, to: 5 }]);
    const as = await getTemplateDraft(db, push.id);
    const before = await saveWorkoutChanges(db, 'w', [1]);
    const changed = (await getTemplateDraft(db, push.id))!.exercises;
    assert.equal(changed[1].rest_seconds, null);
    assert.equal(changed[0].sets.filter((s) => s.tag !== 'warmup').length, 5);
    await undoWorkoutChanges(db, 'w', before!);
    assert.deepEqual(await getTemplateDraft(db, push.id), as);
    assert.deepEqual((await getWorkoutReview(db, 'w'))?.saved, []);
  });

  it('does nothing once the template is gone', async () => {
    await keep('w', [{ kind: 'rest', exercise: 1, to: 120 }]);
    await db.runAsync('UPDATE template SET deleted_at = 1 WHERE id = ?', push.id);
    assert.equal(await saveWorkoutChanges(db, 'w', [0]), null);
    assert.deepEqual((await getWorkoutReview(db, 'w'))?.saved, []);
  });
});

describe('toKeep', () => {
  it('holds what each change changes from, as it was when it was written', async () => {
    await log('w', NOON, 40, [bench(80, [8, 8])]);
    const kept = toKeep(review([{ kind: 'rest', exercise: 0, to: 150 }, { kind: 'sets', exercise: 0, to: 4 }]), await facts('w'));
    assert.deepEqual(kept.from, [120, 3]);
    assert.deepEqual(kept.exercises, [{ id: BENCH, name: 'Bench Press (Barbell)', template_exercise_id: 't-bench' }]);
  });
});

describe('a kept review', () => {
  beforeEach(async () => {
    await log('w', NOON, 40, [bench(80, [8, 8])]);
    await keep('w', []);
  });

  it('never syncs, as it may speak of heart rate', async () => {
    assert.equal(syncedTables.has('workout_review'), false);
    const triggers = await db.getAllAsync<{ sql: string }>(
      "SELECT sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'workout_review'",
    );
    assert.deepEqual(triggers, []);
  });

  it('goes when its workout is deleted', async () => {
    await deleteWorkout(db, 'w');
    assert.equal(await getWorkoutReview(db, 'w'), null);
  });

  it('stays while signing in takes its workout away and brings it back, and goes when it doesn’t come', async () => {
    await db.runAsync('DELETE FROM workout_set WHERE id IS NOT NULL');
    await db.runAsync('DELETE FROM workout_exercise WHERE id IS NOT NULL');
    await db.runAsync('DELETE FROM workout WHERE id = ?', 'w');
    assert.ok(await getWorkoutReview(db, 'w'));
    await dropOrphanReviews(db);
    assert.equal(await getWorkoutReview(db, 'w'), null);
  });

  it('goes with the account’s data on signing out', async () => {
    await endAccount(db, { keepData: true });
    assert.ok(await getWorkoutReview(db, 'w'));
    await endAccount(db, { keepData: false });
    assert.equal(await getWorkoutReview(db, 'w'), null);
  });
});
