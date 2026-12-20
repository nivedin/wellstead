import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ExerciseSession } from '../db/exercises';
import type { WorkoutSet } from '../db/types';
import type { FinishRecord } from '../db/workouts';
import { addDays, startOfDay, startOfWeek } from './days';
import {
  cardOrder,
  durationParts,
  fitCount,
  heroRecords,
  openingCard,
  recordGain,
  recordsText,
  setParts,
  shapeBars,
  shareWeek,
  summaryLine,
  weekPlace,
  weeklyBests,
} from './share-cards';

const record = (name: string, kind: FinishRecord['kind'], set: Partial<FinishRecord['set']>, before = {}) =>
  ({
    set_id: name,
    exercise_id: name,
    name,
    kind,
    unit: null,
    set: { weight_kg: null, reps: null, seconds: null, ...set },
    before: { weight_kg: null, reps: null, seconds: null, ...before },
  }) as FinishRecord;

const set = (weight_kg: number | null, reps: number | null, tag: WorkoutSet['tag'] = 'normal') =>
  ({ id: `${weight_kg}x${reps}${tag}`, weight_kg, reps, seconds: null, tag }) as WorkoutSet;

describe('share cards', () => {
  it('offers Record only with a record, and opens on it', () => {
    assert.deepEqual(cardOrder(false), ['photo', 'full', 'shape', 'sticker', 'week']);
    assert.equal(cardOrder(true)[0], 'record');
    assert.equal(openingCard(cardOrder(true), 'week'), 'record');
  });

  it('opens on the card used last, else Shape', () => {
    assert.equal(openingCard(cardOrder(false), 'week'), 'week');
    assert.equal(openingCard(cardOrder(false), 'record'), 'shape');
    assert.equal(openingCard(cardOrder(false), ''), 'shape');
  });

  it('leads with the heaviest record and keeps three', () => {
    const records = [
      record('Dips', 'bodyweight_reps', { reps: 15 }),
      record('Incline Press', 'weight_reps', { weight_kg: 28, reps: 10 }),
      record('Plank', 'duration', { seconds: 90 }),
      record('Bench Press', 'weight_reps', { weight_kg: 85, reps: 6 }),
    ];
    assert.deepEqual(
      heroRecords(records).map((r) => r.name),
      ['Bench Press', 'Incline Press', 'Dips'],
    );
  });

  it('says what a record beat its best by', () => {
    assert.equal(
      recordGain(record('a', 'weight_reps', { weight_kg: 85, reps: 6 }, { weight_kg: 82.5, reps: 6 }), 'kg'),
      '+2.5 kg',
    );
    assert.equal(
      recordGain(record('a', 'weight_reps', { weight_kg: 85, reps: 6 }, { weight_kg: 82.5, reps: 6 }), 'lb'),
      '+5.5 lb',
    );
    assert.equal(
      recordGain(record('a', 'weight_reps', { weight_kg: 28, reps: 10 }, { weight_kg: 28, reps: 8 }), 'kg'),
      '+2 reps',
    );
    assert.equal(recordGain(record('a', 'bodyweight_reps', { reps: 13 }, { reps: 12 }), 'kg'), '+1 rep');
    assert.equal(recordGain(record('a', 'duration', { seconds: 95 }, { seconds: 90 }), 'kg'), '+5 s');
    assert.equal(recordGain(record('a', 'weight_reps', { weight_kg: 85, reps: 6 }), 'kg'), null);
  });

  it("draws a lift's best a week, up to the workout shared, from three weeks", () => {
    const at = new Date(2026, 11, 19, 19).getTime();
    const session = (daysBefore: number, sets: WorkoutSet[]): ExerciseSession => ({
      workout_id: String(daysBefore),
      workout_name: 'Push',
      ended_at: at - daysBefore * 86_400_000,
      sets,
    });
    const sessions = [
      session(-2, [set(100, 5)]),
      session(0, [set(85, 6)]),
      session(2, [set(80, 6), set(120, 1, 'warmup')]),
      session(14, [set(80, 5)]),
      session(9, [set(70, 5)]),
      session(200, [set(60, 5)]),
    ];
    const bests = weeklyBests(sessions, 'weight_reps', at)!;
    assert.equal(bests.length, 3);
    assert.deepEqual(
      bests.map((b) => Math.round(b.best)),
      [93, 82, 102],
    );
    assert.equal(weekPlace(bests[2].week, at), 1);
    assert.equal(weekPlace(addDays(startOfWeek(startOfDay(at)), -63), at), 0);
    assert.equal(weeklyBests(sessions.slice(0, 3), 'weight_reps', at), null);
  });

  it('makes a bar of each set, with a mark for one without weight', () => {
    const bars = shapeBars([{ sets: [set(60, 10, 'warmup'), set(85, 6)] }, { sets: [set(null, 12)] }], ['85x6normal']);
    assert.deepEqual(bars, [
      { group: 0, value: 600, record: false },
      { group: 0, value: 510, record: true },
      { group: 1, value: null, record: false },
    ]);
  });

  it('fits what it can, keeping room to say how many more', () => {
    assert.equal(fitCount([100, 200, 300], 300, 20), 3);
    assert.equal(fitCount([100, 200, 300], 290, 20), 2);
    assert.equal(fitCount([100, 200, 300], 210, 20), 1);
    assert.equal(fitCount([], 210, 20), 0);
  });

  it('splits a set so its weight can carry the unit', () => {
    assert.deepEqual(setParts({ weight_kg: 80, reps: 8, seconds: null }, 'weight_reps', 'kg'), {
      weight: '80',
      rest: '× 8',
    });
    assert.deepEqual(setParts({ weight_kg: null, reps: 12, seconds: null }, 'bodyweight_reps', 'kg'), {
      weight: null,
      rest: '12 reps',
    });
    assert.deepEqual(setParts({ weight_kg: null, reps: null, seconds: 90 }, 'duration', 'kg'), {
      weight: null,
      rest: '1:30',
    });
  });

  it('writes the time, the summary and the records', () => {
    assert.deepEqual(durationParts(58 * 60), [['58', 'min']]);
    assert.deepEqual(durationParts(171 * 60), [
      ['2', 'h'],
      ['51', 'm'],
    ]);
    const volume = (5610).toLocaleString();
    assert.equal(
      summaryLine({ name: 'Push', seconds: 58 * 60, volume_kg: 5610, set_count: 18 }, 'kg'),
      `Push · 58min · ${volume} kg · 18 sets`,
    );
    assert.equal(summaryLine({ name: 'Core', seconds: 600, volume_kg: 0, set_count: 1 }, 'kg'), 'Core · 10min · 1 set');
    assert.equal(
      recordsText(
        [
          record('Bench Press', 'weight_reps', { weight_kg: 85, reps: 6 }),
          record('Dips', 'bodyweight_reps', { reps: 15 }),
        ],
        'kg',
      ),
      'Bench Press 85 kg × 6\nDips 15 reps',
    );
  });

  it("shows the week as Today's This Week does, and an older week by what was trained", () => {
    const today = startOfDay(new Date(2026, 11, 19, 12).getTime()); // A Saturday.
    const monday = startOfWeek(today);
    const workout = (day: number, name: string) => ({ day, name, seconds: 3000, volume_kg: 5000, set_count: 18 });
    const planned = new Set([1, 3, 5, 0]); // Monday, Wednesday, Friday, Sunday.
    const week = shareWeek(monday, today, [workout(0, 'Pull'), workout(2, 'Legs'), workout(4, 'Push')], planned, 4);
    assert.deepEqual(
      week.days.map((d) => d.state),
      ['trained', 'none', 'trained', 'none', 'trained', 'none', 'planned'],
    );
    assert.equal(week.days[4].shared, true);
    assert.equal(week.days[2].name, 'Legs');
    assert.equal(week.count, '3 of 4');
    assert.equal(week.volume_kg, 15000);
    assert.equal(week.current, true);

    const older = shareWeek(addDays(monday, -7), today, [workout(1, 'Push')], planned, 1);
    assert.equal(older.current, false);
    assert.deepEqual(
      older.days.map((d) => d.state),
      ['none', 'trained', 'none', 'none', 'none', 'none', 'none'],
    );
  });
});
