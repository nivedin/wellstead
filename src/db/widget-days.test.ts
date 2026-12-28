/// <reference types="node" />
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { addDays, startOfDay, startOfWeek } from '@/lib/days';
import type { Shown } from '@/lib/shown';
import { choiceSetting } from '@/lib/today';
import { drawnDay, whyNext, widgetLooks, widgetMinutes, type WidgetData } from '@/lib/widget-data';

import { findExerciseByName } from './exercises';
import { newId } from './id';
import { setScheduleDay } from './schedule';
import { updateSetting } from './settings';
import { newTemplateDraft, saveTemplate } from './templates';
import { openTestDb } from './test-db';
import type { Db } from './types';
import { getWidgetDays } from './widget-days';

const HOUR = 3_600_000;
/** The Wednesday of this week, in the morning. */
const MONDAY = startOfWeek(startOfDay(Date.now()));
const WEDNESDAY = addDays(MONDAY, 2);
const NOW = WEDNESDAY + 7 * HOUR;

const push = ['Bench Press (Barbell)', 'Overhead Press (Barbell)', 'Push-Up'];
const pull = ['Deadlift (Barbell)', 'Bent-Over Row (Barbell)'];

/** A template with two sets of each exercise, planned for `weekdays`. */
async function template(db: Db, name: string, exercises: string[], weekdays: number[] = []): Promise<string> {
  const draft = newTemplateDraft();
  await saveTemplate(db, { ...draft, name, exercises: [] });
  for (const [position, each] of exercises.entries()) {
    const exercise = await findExerciseByName(db, each);
    assert.ok(exercise, each);
    const entry = newId();
    await db.runAsync(
      'INSERT INTO template_exercise (id, template_id, exercise_id, position, created_at, updated_at) VALUES (?, ?, ?, ?, 0, 0)',
      ...[entry, draft.id, exercise.id, position],
    );
    for (const at of [0, 1])
      await db.runAsync(
        'INSERT INTO template_set (id, template_exercise_id, position, created_at, updated_at) VALUES (?, ?, ?, 0, 0)',
        ...[newId(), entry, at],
      );
  }
  for (const weekday of weekdays) await setScheduleDay(db, weekday, draft.id);
  await db.runAsync('UPDATE schedule SET created_at = 0');
  return draft.id;
}

async function workout(db: Db, name: string, exercises: string[], at: number, from: string | null = null) {
  const id = newId();
  await db.runAsync(
    'INSERT INTO workout (id, template_id, name, started_at, ended_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ...[id, from, name, at, at + 46 * 60_000, at, at],
  );
  for (const [position, each] of exercises.entries()) {
    const exercise = await findExerciseByName(db, each);
    const entry = newId();
    await db.runAsync(
      'INSERT INTO workout_exercise (id, workout_id, exercise_id, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      ...[entry, id, exercise!.id, position, at, at],
    );
    await db.runAsync(
      `INSERT INTO workout_set (id, workout_exercise_id, position, weight_kg, reps, completed_at, created_at, updated_at)
       VALUES (?, ?, 0, 80, 5, ?, ?, ?)`,
      ...[newId(), entry, at, at, at],
    );
  }
}

/** Push on Monday, Wednesday and Saturday, Pull on Thursday. */
async function planned() {
  const db = await openTestDb();
  const a = await template(db, 'Push Day', push, [1, 3, 6]);
  const b = await template(db, 'Pull Day', pull, [4]);
  return { db, a, b };
}

describe('getWidgetDays', () => {
  it('tells of today and of every day after it, for two weeks', async () => {
    const { db, a } = await planned();
    await workout(db, 'Push Day', push, MONDAY + 18 * HOUR, a);
    const days = await getWidgetDays(db, NOW);
    assert.deepEqual(days.map((d) => d.day), Array.from({ length: 14 }, (_, i) => addDays(WEDNESDAY, i)));

    const [wednesday, thursday, friday] = days.map((d) => d.today);
    assert.equal(wednesday.label, 'Today · 46 min');
    assert.equal(wednesday.name, 'Push Day');
    assert.equal(wednesday.line, 'Bench Press, Overhead Press +1');
    assert.equal(wednesday.start, `dailygoals://start?template=${a}`);
    assert.deepEqual(wednesday.then, { label: 'Tomorrow', name: 'Pull Day' });
    assert.match(wednesday.lifts[0].load, /^\d+(\.\d+)? kg × \d+$/);
    assert.equal(wednesday.picture.of === 'body' && wednesday.picture.behind, false);

    // Pull has never been done, so there's no time it took and nothing it asks yet.
    assert.equal(thursday.label, 'Today');
    assert.deepEqual(thursday.lifts, [{ name: 'Deadlift', load: '2 sets' }, { name: 'Bent-Over Row', load: '2 sets' }]);
    assert.equal(thursday.picture.of === 'body' && thursday.picture.behind, true);
    assert.deepEqual(thursday.then, { label: 'Tomorrow', name: 'Rest Day' });

    assert.deepEqual([friday.name, friday.start, friday.then], ['Rest Day', undefined, { label: 'Tomorrow', name: 'Push Day' }]);
    assert.equal(friday.picture.of, 'seat');
  });

  it('turns to tomorrow once the workout is done', async () => {
    const { db, a, b } = await planned();
    await workout(db, 'Push Day', push, WEDNESDAY + 6 * HOUR, a);
    const [{ today, week }] = await getWidgetDays(db, NOW);
    assert.deepEqual(today.done, { name: 'Push Day', took: '46 min' });
    assert.deepEqual([today.when, today.name, today.start], ['Tomorrow', 'Pull Day', undefined]);
    assert.equal(week.days[2].plate, 'done');
    assert.equal(week.next, 3);

    // The day before a rest day: when the next one is.
    await workout(db, 'Pull Day', pull, addDays(WEDNESDAY, 1) + 6 * HOUR, b);
    const [thursday] = await getWidgetDays(db, addDays(WEDNESDAY, 1) + 8 * HOUR);
    assert.deepEqual([thursday.today.when, thursday.today.name, thursday.today.line], ['Tomorrow', 'Rest Day', 'Push Day on Saturday']);
    assert.equal(thursday.today.picture.of, 'seat');
  });

  it('follows the week, and starts the next one empty', async () => {
    const { db, a } = await planned();
    await workout(db, 'Push Day', push, MONDAY + 18 * HOUR, a);
    const days = await getWidgetDays(db, NOW);
    const { week } = days[0];
    assert.deepEqual([week.count, week.of, week.today, week.next], [1, 4, 2, 2]);
    assert.deepEqual(week.days.map((d) => d.plate), ['done', 'rest', 'open', 'open', 'rest', 'open', 'rest']);
    assert.deepEqual(week.days.map((d) => d.name), ['Push Day', 'Rest', 'Push Day', 'Pull Day', 'Rest', 'Push Day', 'Rest']);
    // By Friday, with nothing done since, what's gone by isn't pointed out.
    assert.deepEqual(days[2].week.days.map((d) => d.faint), [false, false, true, true, false, false, true]);
    assert.equal(days[2].week.next, 5);
    const monday = days[5].week;
    assert.deepEqual([monday.start, monday.count, monday.today, monday.next], [addDays(MONDAY, 7), 0, 0, 0]);
    // On Sunday the next one is Monday's.
    assert.equal(days[4].week.next, -1);
    assert.deepEqual(days[4].week.picture, days[5].today.picture);
  });

  it('says what the streak comes to, week by week', async () => {
    const { db, a } = await planned();
    for (const day of [0, 2, 3, 5]) await workout(db, 'Push Day', push, addDays(MONDAY, day - 7) + 10 * HOUR, a);
    const days = await getWidgetDays(db, NOW);
    const [now, next] = [days[0].streak, days[5].streak];
    assert.deepEqual([now.number, now.unit, now.line, now.whole], [1, 'week', '4 workouts to 2', false]);
    assert.deepEqual(now.picture, { of: 'bar', load: { weeks: 1, parts: 4, done: 0, paused: false } });
    // A week let go by pauses it.
    assert.equal(next.line, 'Paused · 4 workouts to 2');
  });

  it('puts the best one forward without a plan, and says why today only', async () => {
    const { db, a } = await planned();
    for (const weekday of [1, 3, 4, 6]) await setScheduleDay(db, weekday, null);
    await workout(db, 'Push Day', push, addDays(WEDNESDAY, -6) + 10 * HOUR, a);
    const days = await getWidgetDays(db, NOW);
    const [now, later] = [days[0].today, days[1].today];
    assert.equal(now.when, 'Up Next');
    assert.ok(now.start?.startsWith('dailygoals://start?template='));
    assert.ok(now.then?.name);
    assert.deepEqual([later.name, later.then], [now.name, undefined]);
    assert.deepEqual([days[0].week.of, days[0].week.next], [0, -1]);
  });

  it('goes by what was chosen for today instead, on a rest day too', async () => {
    const { db, b } = await planned();
    await updateSetting(db, 'today_choice', choiceSetting(b, NOW));
    const days = await getWidgetDays(db, NOW);
    assert.deepEqual([days[0].today.when, days[0].today.name], ['Today', 'Pull Day']);
    const friday = addDays(WEDNESDAY, 2) + 7 * HOUR;
    await updateSetting(db, 'today_choice', choiceSetting(b, friday));
    assert.equal((await getWidgetDays(db, friday))[0].today.start, `dailygoals://start?template=${b}`);
  });

  it('offers an empty workout with nothing else to go by', async () => {
    const db = await openTestDb();
    const [{ today, streak }] = await getWidgetDays(db, NOW);
    assert.deepEqual([today.name, today.start, today.lifts], ['Empty Workout', 'dailygoals://start', []]);
    assert.equal(streak.line, 'to your first plate');
  });

  it('is written as the file both phones test against', async () => {
    const { db, a } = await planned();
    await workout(db, 'Push Day', push, MONDAY + 18 * HOUR, a);
    const picture = (shown: Shown) => ({ name: `${shown.of}-*.webp`, from: 0 });
    // Days of 24 hours from one that never moves, whatever today is and wherever this runs.
    const FIRST = 1_800_000_000_000;
    const at = (day: number) => FIRST + Math.round((day - WEDNESDAY) / (24 * HOUR)) * 24 * HOUR;
    const lit = { done: 'day-done-lit.png', open: 'day-open-lit.png', rest: 'day-rest-lit.png' };
    const data: WidgetData = {
      days: (await getWidgetDays(db, NOW)).map((day) => {
        const drawn = drawnDay(day, picture);
        return { ...drawn, day: at(day.day), week: { ...drawn.week, start: at(day.week.start) } };
      }),
      protein: { goal: 140, grams: 62, usual: 30 },
      water: { goal: 2500, amount: 1250, glass: 250, unit: 'ml' },
      steps: { start: at(MONDAY), days: [8200, 6100, 4321, 0, 0, 0, 0], on: FIRST, goal: 8000 },
      looks: widgetLooks('burgundy'),
      figure: { plain: 'stand-*.webp', lit: 'stand-lit-*.webp' },
      plates: { done: 'day-done.png', open: 'day-open.png', rest: 'day-rest.png', today: lit },
    };
    const ids = new Map<string, string>();
    const text = JSON.stringify(data, null, 2).replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,
      (id) => ids.get(id) ?? ids.set(id, `template-${ids.size + 1}`).get(id)!,
    );
    const file = 'fixtures/home-widgets/home.json';
    if (!existsSync(file) || readFileSync(file, 'utf8') !== `${text}\n`) {
      mkdirSync('fixtures/home-widgets', { recursive: true });
      writeFileSync(file, `${text}\n`);
    }
  });
});

describe('the widgets’ words', () => {
  it('split a reason in two', () => {
    assert.deepEqual(whyNext('Quads 4 of 12 sets this week'), { label: 'Quads', name: '4 of 12 sets' });
    assert.deepEqual(whyNext('Chest and Triceps recovered'), { label: 'Chest and Triceps', name: 'Recovered' });
    assert.deepEqual(whyNext('Back still recovering'), { label: 'Back', name: 'Still recovering' });
    assert.equal(whyNext(undefined), undefined);
  });

  it('say how long a workout is', () => {
    assert.equal(widgetMinutes(20), '1 min');
    assert.equal(widgetMinutes(46 * 60 + 12), '46 min');
    assert.equal(widgetMinutes(125 * 60), '2 h 05');
  });
});
