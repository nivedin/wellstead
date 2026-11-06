import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, startOfWeek } from './days';
import { completedVolume, monthWeeks, monthsBetween, restDays, startOfMonth, type TrainingEntry, weekStreak, weeklyTotals, workoutsByDay } from './training';

// A Thursday.
const today = new Date(2026, 10, 5).getTime();
const thisWeek = startOfWeek(today);

const entry = (day: number, hours = 1, volume_kg = 100, reps = 10): TrainingEntry => ({
  id: String(day),
  name: 'Push',
  started_at: day + 9 * 3_600_000,
  ended_at: day + (9 + hours) * 3_600_000,
  volume_kg,
  reps,
});

describe('weeklyTotals', () => {
  const entries = [entry(today, 1.5, 200, 20), entry(addDays(today, -1), 1, 100, 10), entry(addDays(today, -7), 2, 50, 5)];

  it('adds up each week, oldest first', () => {
    const start = addDays(thisWeek, -7);
    assert.deepEqual(weeklyTotals(entries, 'duration', 'kg', start), [
      { week: addDays(thisWeek, -7), total: 2 },
      { week: thisWeek, total: 2.5 },
    ]);
    assert.equal(weeklyTotals(entries, 'reps', 'kg', start)[1].total, 30);
    assert.equal(weeklyTotals(entries, 'volume', 'kg', start)[1].total, 300);
  });

  it('leaves out weeks before the start', () => {
    assert.equal(weeklyTotals(entries, 'duration', 'kg', thisWeek).length, 1);
  });

  it('converts volume to the unit', () => {
    assert.ok(weeklyTotals([entry(today, 1, 100)], 'volume', 'lb', thisWeek)[0].total > 220);
  });
});

describe('weekStreak', () => {
  it('counts weeks in a row, this one included', () => {
    assert.equal(weekStreak([entry(today), entry(addDays(today, -7)), entry(addDays(today, -14))], today), 3);
  });

  it('holds while this week has no workout yet', () => {
    assert.equal(weekStreak([entry(addDays(today, -7)), entry(addDays(today, -14))], today), 2);
  });

  it('counts a week once, however many workouts', () => {
    assert.equal(weekStreak([entry(today), entry(addDays(today, -1))], today), 1);
  });

  it('breaks on a week off', () => {
    assert.equal(weekStreak([entry(today), entry(addDays(today, -14))], today), 1);
    assert.equal(weekStreak([entry(addDays(today, -14))], today), 0);
  });
});

describe('restDays', () => {
  it('counts days since the last workout', () => {
    assert.equal(restDays([entry(addDays(today, -9)), entry(addDays(today, -1))], today), 1);
    assert.equal(restDays([entry(today)], today), 0);
    assert.equal(restDays([], today), null);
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
  it('lists every month, across a year end', () => {
    const months = monthsBetween(new Date(2025, 10, 20).getTime(), new Date(2026, 1, 3).getTime());
    assert.deepEqual(months.map((m) => new Date(m).getMonth()), [10, 11, 0, 1]);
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
