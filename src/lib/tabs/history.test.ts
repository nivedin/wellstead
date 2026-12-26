/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { WorkoutSummary } from '@/db/workouts';

import { didNames, historyItems } from './history';

const at = (year: number, month: number, day: number) =>
  ({ id: `${year}-${month}-${day}`, started_at: new Date(year, month, day, 18).getTime() }) as WorkoutSummary;

describe('historyItems', () => {
  const now = new Date(2026, 11, 26).getTime();
  it('is nothing without a workout', () => assert.deepEqual(historyItems([], now), []));

  it('has each month over its workouts with how many there are, and says the year of an earlier one', () => {
    const items = historyItems([at(2026, 11, 24), at(2026, 11, 2), at(2026, 10, 28), at(2025, 11, 30)], now);
    assert.deepEqual(
      items.map((item) => (item.type === 'month' ? [item.title, item.count] : item.type === 'workout' ? item.workout.id : item.type)),
      ['title', ['December', 2], '2026-11-24', '2026-11-2', ['November', 1], '2026-10-28', ['December 2025', 1], '2025-11-30'],
    );
  });
});

describe('didNames', () => {
  const plain = (text: string) => text.replaceAll('\u00a0', ' ').replaceAll('\u2011', '-');
  const legs = [
    { name: 'Squat (Barbell)', set_count: 4 },
    { name: 'Romanian Deadlift (Barbell)', set_count: 3 },
    { name: 'Leg Press (Machine)', set_count: 3 },
    { name: 'Calf Raise (Machine)', set_count: 1 },
  ];
  it('names three and says how many more there are', () => {
    assert.equal(plain(didNames(legs, 36)), '4 × Squat, 3 × Romanian Deadlift, 3 × Leg Press +1');
    assert.equal(plain(didNames(legs.slice(0, 1), 36)), '4 × Squat');
    assert.equal(didNames([], 36), '');
  });

  it('keeps an exercise on one line, and names fewer where three take more than two', () => {
    assert.ok(didNames(legs, 36).includes('3\u00a0×\u00a0Leg\u00a0Press\u00a0+1'));
    const push = [
      { name: 'Bench Press (Barbell)', set_count: 3 },
      { name: 'Incline Bench Press (Dumbbell)', set_count: 3 },
      { name: 'Seated Overhead Press (Dumbbell)', set_count: 3 },
      { name: 'Lateral Raise (Dumbbell)', set_count: 4 },
    ];
    assert.equal(plain(didNames(push, 36)), '3 × Bench Press, 3 × Incline Bench Press +2');
    // One that's longer than a line has to be cut in two.
    assert.ok(didNames([{ name: 'Single Leg Romanian Deadlift Behind the Back', set_count: 2 }], 36).includes('Leg Romanian'));
  });
});
