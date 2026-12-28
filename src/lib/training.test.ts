import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays } from './days';
import {
  addMonths,
  completedVolume,
  countByMonth,
  daysTrained,
  monthGains,
  monthTotals,
  monthWeeks,
  plannedAhead,
  startOfMonth,
  type TrainingEntry,
  weekCount,
  weekWorkouts,
  workoutsByDay,
  yearMonths,
} from './training';

// A Thursday.
const today = new Date(2026, 10, 5).getTime();

const entry = (day: number, hours = 1, volume_kg = 100, reps = 10): TrainingEntry => ({
  id: String(day),
  name: 'Push',
  started_at: day + 9 * 3_600_000,
  ended_at: day + (9 + hours) * 3_600_000,
  volume_kg,
  reps,
});

describe('weekCount', () => {
  it('counts against the plan, or alone without one', () => {
    assert.equal(weekCount(2, 4), '2 of 4');
    assert.equal(weekCount(5, 4), '5 of 4');
    assert.equal(weekCount(2, 0), '2');
  });
});

describe('weekWorkouts', () => {
  it('has every workout of the week, two on one day included', () => {
    const monday = addDays(today, -3);
    const twice = { ...entry(monday, 1), id: 'second', started_at: monday + 18 * 3_600_000 };
    const log = [entry(addDays(monday, 7)), twice, entry(monday), entry(addDays(monday, -1))];
    assert.deepEqual(weekWorkouts(log, monday).map((e) => e.id), ['second', String(monday)]);
    assert.equal(daysTrained(log, monday).size, 1);
  });
});

describe('plannedAhead', () => {
  // Thursday to Sunday are left; Monday's plan has passed.
  const planned = new Map([
    [1, 'Push'],
    [4, 'Pull'],
    [6, 'Legs'],
  ]);

  it("gives this week's planned days from today on", () => {
    const ahead = plannedAhead(planned, new Map(), today);
    assert.deepEqual([...ahead], [
      [today, 'Pull'],
      [addDays(today, 2), 'Legs'],
    ]);
  });

  it('leaves out a day already trained', () => {
    const byDay = workoutsByDay([entry(today)]);
    assert.deepEqual([...plannedAhead(planned, byDay, today).keys()], [addDays(today, 2)]);
  });
});

describe('workoutsByDay', () => {
  it('groups by local day, earliest first', () => {
    const late = { ...entry(today), id: 'late', started_at: today + 20 * 3_600_000 };
    const early = { ...entry(today), id: 'early' };
    assert.deepEqual(workoutsByDay([late, early]).get(today)?.map((e) => e.id), ['early', 'late']);
  });
});

describe('months', () => {
  it('steps by month, across a year end', () => {
    const november = startOfMonth(today);
    assert.equal(addMonths(november, 2), new Date(2027, 0, 1).getTime());
    assert.equal(addMonths(november, -11), new Date(2025, 11, 1).getTime());
  });

  it("lists the year's months", () => {
    const months = yearMonths(today);
    assert.equal(months.length, 12);
    assert.equal(months[0], new Date(2026, 0, 1).getTime());
    assert.equal(months[11], new Date(2026, 11, 1).getTime());
  });

  it('counts workouts by month', () => {
    const counts = countByMonth([entry(today), entry(addDays(today, 1)), entry(addDays(today, -30))]);
    assert.deepEqual([...counts], [
      [startOfMonth(today), 2],
      [new Date(2026, 9, 1).getTime(), 1],
    ]);
  });

  it('lays a month out in Monday-first weeks', () => {
    // November 2026 starts on a Sunday and ends on a Monday.
    const weeks = monthWeeks(startOfMonth(today));
    assert.equal(weeks.length, 6);
    assert.deepEqual(weeks[0].slice(0, 6), [null, null, null, null, null, null]);
    assert.equal(new Date(weeks[0][6]!).getDate(), 1);
    assert.equal(new Date(weeks[5][0]!).getDate(), 30);
    assert.equal(weeks[5][1], null);
    assert.ok(weeks.every((week) => week.length === 7));
  });
});

describe('monthTotals', () => {
  const november = startOfMonth(today);
  const workout = (day: number, hours: number, volume_kg: number, record_count: number) => ({
    ...entry(day, hours, volume_kg),
    record_count,
  });

  it("adds up the month's workouts only", () => {
    const workouts = [
      workout(today, 1, 1000, 2),
      workout(addDays(today, 1), 0.5, 500, 0),
      // October 31st and December 1st.
      workout(addDays(november, -1), 1, 9000, 9),
      workout(addMonths(november, 1), 1, 9000, 9),
    ];
    assert.deepEqual(monthTotals(workouts, november), { workouts: 2, seconds: 5400, volumeKg: 1500, bests: 2 });
  });

  it('counts an unfinished workout as no time', () => {
    const open = { ...workout(today, 1, 0, 0), ended_at: null };
    assert.equal(monthTotals([open], november).seconds, 0);
  });
});

describe('monthGains', () => {
  const totals = (workouts: number, seconds: number, volumeKg: number, bests: number) => ({
    workouts,
    seconds,
    volumeKg,
    bests,
  });

  it('gives only what went up', () => {
    assert.deepEqual(monthGains(totals(9, 30000, 50000, 5), totals(7, 32000, 40000, 5)), {
      workouts: 2,
      seconds: null,
      volumeKg: 10000,
      bests: null,
    });
  });

  it('gives nothing after a month without workouts', () => {
    assert.deepEqual(monthGains(totals(3, 9000, 9000, 1), totals(0, 0, 0, 0)), {
      workouts: null,
      seconds: null,
      volumeKg: null,
      bests: null,
    });
  });
});

describe('completedVolume', () => {
  const set = (weight_kg: number | null, reps: number | null, tag = 'normal', completed_at: number | null = 1) => ({
    weight_kg,
    reps,
    tag,
    completed_at,
  });

  it('adds weight times reps', () => {
    assert.equal(completedVolume([set(100, 5), set(60, 10)]), 1100);
  });

  it('skips sets not finished yet', () => {
    assert.equal(completedVolume([set(100, 5), set(100, 5, 'normal', null)]), 500);
  });

  it('skips warm-ups', () => {
    assert.equal(completedVolume([set(40, 10, 'warmup'), set(100, 5, 'failure')]), 500);
  });

  it('counts assisted sets as zero', () => {
    assert.equal(completedVolume([set(-20, 8), set(null, 8)]), 0);
  });
});
