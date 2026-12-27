/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, startOfDay, startOfWeek } from '../lib/days';

import { findExerciseByName } from './exercises';
import { newId } from './id';
import { setScheduleDay } from './schedule';
import { finishedWeek, getStreak, getStreakAfter, getWeekDays } from './streak';
import { deleteTemplate, newTemplateDraft, saveTemplate } from './templates';
import { openTestDb } from './test-db';
import type { Db } from './types';

const HOUR = 3_600_000;
/** Now is the Sunday evening of this week, so every one of its days has come. */
const MONDAY = startOfWeek(startOfDay(Date.now()));
const NOW = addDays(MONDAY, 6) + 20 * HOUR;

async function workout(db: Db, at: number, { done = true, finished = true } = {}): Promise<string> {
  const exercise = await findExerciseByName(db, 'Bench Press (Barbell)');
  const [id, entry] = [newId(), newId()];
  await db.runAsync(
    'INSERT INTO workout (id, name, started_at, ended_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    ...[id, 'Push', at, finished ? at + HOUR : null, at, at],
  );
  await db.runAsync(
    `INSERT INTO workout_exercise (id, workout_id, exercise_id, position, created_at, updated_at)
     VALUES (?, ?, ?, 0, ?, ?)`,
    ...[entry, id, exercise!.id, at, at],
  );
  await db.runAsync(
    `INSERT INTO workout_set (id, workout_exercise_id, position, weight_kg, reps, completed_at, created_at, updated_at)
     VALUES (?, ?, 0, 60, 8, ?, ?, ?)`,
    ...[newId(), entry, done ? at : null, at, at],
  );
  return id;
}

/** A template planned for `weekdays`, as if since long ago. */
async function plan(db: Db, weekdays: number[]): Promise<string> {
  const draft = newTemplateDraft();
  await saveTemplate(db, { ...draft, name: 'Push', exercises: [] });
  for (const weekday of weekdays) await setScheduleDay(db, weekday, draft.id);
  await db.runAsync('UPDATE schedule SET created_at = 0');
  return draft.id;
}

const on = (weeksAgo: number, day: number) => addDays(MONDAY, day - 7 * weeksAgo) + 10 * HOUR;

describe('getWeekDays', () => {
  it('gives each day the last workout begun on it', async () => {
    const db = await openTestDb();
    await workout(db, on(0, 0));
    const second = await workout(db, on(0, 0) + 4 * HOUR);
    const sunday = await workout(db, on(0, 6));
    // Another week's, one with nothing done and one still running don't count.
    await workout(db, on(1, 2));
    await workout(db, on(0, 3), { done: false });
    await workout(db, on(0, 4), { finished: false });
    const days = await getWeekDays(db, MONDAY);
    assert.deepEqual(days.map((day) => day?.id ?? null), [second, null, null, null, null, null, sunday]);
    assert.equal(days[0]?.name, 'Push');
  });
});

describe('getStreak', () => {
  it('counts finished workouts against the weekly schedule', async () => {
    const db = await openTestDb();
    await plan(db, [1, 3]);
    for (const weeksAgo of [2, 1]) for (const day of [0, 2]) await workout(db, on(weeksAgo, day));
    await workout(db, on(0, 0));
    assert.deepEqual(await getStreak(db, NOW), {
      weeks: 2,
      best: 2,
      paused: false,
      done: 1,
      target: 2,
      complete: false,
    });
  });

  it('leaves out workouts still running, deleted, or with nothing done', async () => {
    const db = await openTestDb();
    await workout(db, on(0, 0), { finished: false });
    await workout(db, on(0, 1), { done: false });
    const gone = await workout(db, on(0, 2));
    await db.runAsync('UPDATE workout SET deleted_at = 1 WHERE id = ?', gone);
    assert.equal((await getStreak(db, NOW)).done, 0);
  });

  it('keeps weeks gone by as they were when the schedule changes', async () => {
    const db = await openTestDb();
    const template = await plan(db, [1, 3]);
    for (const weeksAgo of [2, 1]) for (const day of [0, 2]) await workout(db, on(weeksAgo, day));
    for (const weekday of [2, 4, 5]) await setScheduleDay(db, weekday, template);
    assert.equal((await getStreak(db, NOW)).weeks, 2);
    await setScheduleDay(db, 1, null);
    assert.equal((await getStreak(db, NOW)).weeks, 2);
  });

  it('keeps weeks gone by when the template they were planned with is deleted', async () => {
    const db = await openTestDb();
    const template = await plan(db, [1, 3, 5]);
    // One of three: a missed week, whatever becomes of the plan.
    await workout(db, on(1, 0));
    await deleteTemplate(db, template);
    const streak = await getStreak(db, Date.now());
    assert.equal(streak.weeks, 0);
    assert.equal(streak.target, 1);
  });
});

describe('finishedWeek', () => {
  it('is the workout that reached the plan, and no other', async () => {
    const db = await openTestDb();
    await plan(db, [1, 3]);
    const [first, second, third] = [await workout(db, on(0, 0)), await workout(db, on(0, 1)), await workout(db, on(0, 2))];
    assert.equal(await finishedWeek(db, first, NOW), false);
    assert.equal(await finishedWeek(db, second, NOW), true);
    assert.equal(await finishedWeek(db, third, NOW), false);
  });

  it('is the week it began in, for one that ends after Sunday midnight', async () => {
    const db = await openTestDb();
    const late = await workout(db, addDays(MONDAY, 7) - 30 * 60_000);
    const justAfter = addDays(MONDAY, 7) + 30 * 60_000;
    assert.equal(await finishedWeek(db, late, justAfter), true);
    const streak = await getStreakAfter(db, late, justAfter);
    assert.equal(streak.complete, true);
    assert.equal(streak.weeks, 1);
  });
});
