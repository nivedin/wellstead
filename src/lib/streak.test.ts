/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, startOfDay, startOfWeek } from './days';
import { milestonePlates, streakLine, streakOf, streakWeeks, weekTarget, type PlanSpan, type Streak } from './streak';

const HOUR = 3_600_000;
/** Sunday 20 December 2026, 6 PM. */
const NOW = new Date(2026, 11, 20, 18).getTime();
const MONDAY = startOfWeek(startOfDay(NOW));
/** 6 PM on day `day` (0 for Monday) of the week `weeksAgo` before this one. */
const on = (weeksAgo: number, day: number) => addDays(MONDAY, -7 * weeksAgo + day) + 18 * HOUR;
const LONG_AGO = on(300, 0);
/** Tuesday, Wednesday, Friday, Sunday. */
const four: PlanSpan[] = [2, 3, 5, 0].map((weekday) => ({ weekday, from: LONG_AGO, to: null }));
/** `workouts` done in each week, this week last. */
const history = (...workouts: number[]) =>
  workouts.flatMap((n, i) => Array.from({ length: n }, (_, day) => on(workouts.length - 1 - i, day)));
const streak = (workouts: number[], spans = four, now = NOW) => streakOf(streakWeeks(workouts, spans, now));

describe('streak', () => {
  it('counts the weeks in a row that had the plan’s workouts', () => {
    assert.deepEqual(streak(history(4, 4, 4, 4, 4, 4, 3)), {
      weeks: 6,
      best: 6,
      paused: false,
      done: 3,
      target: 4,
      complete: false,
    });
  });

  it('adds this week the moment it is finished', () => {
    const now = streak(history(4, 4, 4));
    assert.equal(now.weeks, 3);
    assert.equal(now.complete, true);
  });

  it('counts workouts on any day, and more than planned', () => {
    assert.equal(streak([on(1, 0), on(1, 0), on(1, 1), on(1, 6), on(1, 6)]).weeks, 1);
  });

  it('pauses for one missed week and keeps its number', () => {
    const now = streak(history(4, 4, 4, 1, 0));
    assert.equal(now.weeks, 3);
    assert.equal(now.paused, true);
  });

  it('carries on from a pause once a week is finished, and is no longer paused', () => {
    const now = streak(history(4, 4, 4, 0, 4));
    assert.equal(now.weeks, 4);
    assert.equal(now.paused, false);
    assert.equal(streak(history(4, 4, 4, 0, 4, 2)).paused, false);
  });

  it('ends after two missed weeks in a row, and keeps the best', () => {
    const now = streak(history(4, 4, 4, 4, 0, 3, 1));
    assert.equal(now.weeks, 0);
    assert.equal(now.paused, false);
    assert.equal(now.best, 4);
  });

  it('never counts the week under way as missed, even in its last minute', () => {
    const lastMinute = addDays(MONDAY, 7) - 60_000;
    assert.equal(streak(history(4, 4, 0, 0), four, lastMinute).weeks, 2);
    // A minute later it is.
    assert.equal(streak(history(4, 4, 0, 0), four, addDays(MONDAY, 7)).weeks, 0);
  });

  it('starts from nothing without a workout', () => {
    assert.deepEqual(streak([], []), { weeks: 0, best: 0, paused: false, done: 0, target: 1, complete: false });
  });

  it('asks one workout a week without a plan', () => {
    assert.equal(streak(history(1, 2, 1, 1), []).weeks, 4);
  });

  it('leaves out a workout dated ahead of now', () => {
    assert.equal(streak([on(1, 0), on(-3, 0)], []).weeks, 1);
  });
});

describe('weekTarget', () => {
  it('asks only for the days left when the plan is made midweek', () => {
    // Made on Wednesday at noon: Wednesday, Friday and Sunday are left of the four.
    const made = four.map((span) => ({ ...span, from: addDays(MONDAY, 2) + 12 * HOUR }));
    assert.equal(weekTarget(MONDAY, made, NOW), 3);
    assert.equal(weekTarget(addDays(MONDAY, 7), made, NOW + 7 * 86_400_000), 4);
  });

  it('asks for one workout of a plan made after its last day', () => {
    const monday = [{ weekday: 1, from: NOW, to: null }];
    assert.equal(weekTarget(MONDAY, monday, NOW), 1);
  });

  it('judges a past week by the plan it had, not the one that replaced it', () => {
    const changed = on(2, 0) - HOUR * 18;
    const spans = [...four.map((span) => ({ ...span, to: changed })), { weekday: 1, from: changed, to: null }];
    assert.equal(weekTarget(addDays(MONDAY, -21), spans, NOW), 4);
    assert.equal(weekTarget(addDays(MONDAY, -14), spans, NOW), 1);
    // Three of four workouts was a miss then, and stays one now that the plan is a day a week.
    assert.equal(streak(history(4, 3, 1, 1, 1), spans).weeks, 4);
    assert.equal(streak(history(4, 4, 1, 1, 1), spans).weeks, 5);
  });

  it('does not ask twice for a missed day moved later in the week', () => {
    // Friday's workout is moved to Saturday on Saturday morning.
    const moved = addDays(MONDAY, 5) + 9 * HOUR;
    const spans = [
      ...four.filter((span) => span.weekday !== 5),
      { weekday: 5, from: LONG_AGO, to: moved },
      { weekday: 6, from: moved, to: null },
    ];
    assert.equal(weekTarget(MONDAY, spans, NOW), 4);
  });

  it('counts a day once when its template is changed, or two phones planned it', () => {
    const changed = addDays(MONDAY, 2);
    const spans = [
      { weekday: 5, from: LONG_AGO, to: changed },
      { weekday: 5, from: changed, to: null },
      { weekday: 5, from: LONG_AGO, to: null },
    ];
    assert.equal(weekTarget(MONDAY, spans, NOW), 1);
  });
});

describe('milestonePlates', () => {
  const toGo = (weeks: number, best = weeks) => milestonePlates({ weeks, best }).map((p) => (p.earned ? 'earned' : p.toGo));

  it('counts down to each', () => {
    assert.deepEqual(toGo(0), [4, 12, 26, 52]);
    assert.deepEqual(toGo(6), ['earned', 6, 20, 46]);
  });

  it('keeps what a streak that ended had earned', () => {
    assert.deepEqual(toGo(2, 13), ['earned', 'earned', 24, 50]);
  });

  it('always has one ahead, a year at a time', () => {
    assert.deepEqual(milestonePlates({ weeks: 52, best: 52 }).at(-1), { weeks: 104, earned: false, toGo: 52 });
    assert.equal(milestonePlates({ weeks: 110, best: 110 }).at(-1)?.weeks, 156);
  });
});

describe('streakLine', () => {
  const base: Streak = { weeks: 6, best: 6, paused: false, done: 3, target: 4, complete: false };
  it('says the one next step', () => {
    assert.equal(streakLine(base), '1 workout to 7');
    assert.equal(streakLine({ ...base, done: 0, paused: true }), 'Paused · 4 workouts to 7');
    assert.equal(streakLine({ ...base, weeks: 0, done: 0 }), '4 workouts to your first plate');
    assert.equal(streakLine({ ...base, weeks: 7, done: 4, complete: true }), '1 more to your next steel plate');
    assert.equal(streakLine({ ...base, weeks: 8, done: 4, complete: true }), 'Steel plate earned');
  });
});
