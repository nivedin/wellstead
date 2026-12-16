/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Equipment, ExerciseKind, SetTag, TrainingGoal, Unit } from '@/db/types';

import { addDays, startOfDay } from './days';
import { endsBreak, setsToFill, suggestTarget, type PastSet } from './progression';

const day = 86_400_000;
const lb = 0.45359237;
const now = 100 * day;

const set = (weight_kg: number | null, reps: number | null, more: Partial<PastSet> = {}): PastSet => ({
  weight_kg,
  reps,
  seconds: null,
  rpe: null,
  tag: 'normal' as SetTag,
  ...more,
});
const sets = (weight: number, ...reps: number[]) => reps.map((r) => set(weight, r));

type Options = {
  name?: string;
  equipment?: Equipment;
  kind?: ExerciseKind;
  goal?: TrainingGoal;
  unit?: Unit;
  at?: number;
  afterBreak?: boolean;
};

function suggestion(
  sessions: PastSet[][],
  {
    name = 'Bench Press (Barbell)',
    equipment = 'barbell',
    kind = 'weight_reps',
    goal = 'muscle',
    unit = 'kg',
    at = now - 3 * day,
    afterBreak,
  }: Options = {},
) {
  return suggestTarget({
    sessions: sessions.map((s, i) => ({ at: at - i * 3 * day, sets: s })),
    exercise: { name, equipment, kind },
    goal,
    unit,
    now,
    afterBreak,
  });
}

function target(sessions: PastSet[][], options?: Options) {
  const result = suggestion(sessions, options);
  if (!result) return null;
  const { weight_kg, reps, seconds } = result;
  return { weight_kg, reps, seconds };
}

const why = (sessions: PastSet[][], options?: Options) => suggestion(sessions, options)?.why;

describe('suggestTarget', () => {
  it('has nothing to suggest without history', () => {
    assert.equal(target([]), null);
    assert.equal(target([[set(60, 8, { tag: 'warmup' })]]), null);
  });

  it('adds a rep while inside the rep range', () => {
    assert.deepEqual(target([sets(60, 8, 8, 8)]), { weight_kg: 60, reps: 9, seconds: null });
  });

  it('adds weight once every set reaches the top of the range', () => {
    assert.deepEqual(target([sets(60, 12, 12, 12)]), { weight_kg: 62.5, reps: 10, seconds: null });
  });

  it('uses the goal’s rep range', () => {
    assert.deepEqual(target([sets(100, 6, 6, 6)], { goal: 'strength' }), { weight_kg: 102.5, reps: 5, seconds: null });
    assert.deepEqual(target([sets(100, 4, 4, 4)], { goal: 'strength' }), { weight_kg: 100, reps: 5, seconds: null });
  });

  it('holds when reps fell away across the sets', () => {
    assert.deepEqual(target([sets(60, 10, 8, 7)]), { weight_kg: 60, reps: 10, seconds: null });
  });

  it('holds after a set to failure or a very hard RPE', () => {
    const failed = [set(60, 10), set(60, 10, { tag: 'failure' })];
    assert.deepEqual(target([failed]), { weight_kg: 60, reps: 10, seconds: null });
    const hard = [set(60, 10, { rpe: 10 }), set(60, 10, { rpe: 9.5 })];
    assert.deepEqual(target([hard]), { weight_kg: 60, reps: 10, seconds: null });
  });

  it('moves up early when logged RPE says it was easy', () => {
    const easy = [set(60, 8, { rpe: 6 }), set(60, 8, { rpe: 7 })];
    assert.equal(target([easy])?.weight_kg, 62.5);
  });

  it('builds back up to the range when reps are below it', () => {
    assert.deepEqual(target([sets(60, 5, 5, 5)]), { weight_kg: 60, reps: 8, seconds: null });
  });

  it('judges the top weight, ignoring warm-ups, drops and lighter sets', () => {
    const session = [set(20, 12, { tag: 'warmup' }), ...sets(60, 8, 8), set(40, 15), set(30, 20, { tag: 'drop' })];
    assert.deepEqual(target([session]), { weight_kg: 60, reps: 9, seconds: null });
  });

  it('backs off 10% when performance has fallen across three sessions', () => {
    const result = target([sets(70, 6, 6, 6), sets(70, 8, 8, 8), sets(70, 9, 9, 9)]);
    assert.deepEqual(result, { weight_kg: 62.5, reps: 8, seconds: null });
  });

  it('eases back in after a long gap', () => {
    const result = target([sets(100, 8, 8, 8)], { at: now - 40 * day });
    assert.deepEqual(result, { weight_kg: 90, reps: 8, seconds: null });
  });

  it('keeps a back-off inside the goal’s rep range', () => {
    const slipped = [sets(70, 9, 9), sets(70, 10, 10), sets(70, 12, 12)];
    assert.equal(target(slipped, { goal: 'fitness' })?.reps, 10);
  });

  it('rounds to the steps this exercise has been loaded in', () => {
    assert.equal(target([sets(60, 12, 12), sets(50, 8, 8), sets(40, 8, 8)])?.weight_kg, 65);
    const dumbbell = { name: 'Lateral Raise (Dumbbell)', equipment: 'dumbbell' } as const;
    assert.equal(target([sets(6, 12, 12), sets(4, 8, 8), sets(2, 8, 8)], dumbbell)?.weight_kg, 8);
  });

  it('never suggests a barbell weight the plates can’t make', () => {
    // 60, 70 and 86 all divide by 2, but no gym loads a barbell that way.
    assert.equal(target([sets(70, 9, 5, 5), sets(60, 8), sets(86, 4, 4, 4)])?.weight_kg, 62.5);
  });

  it('lands back on a real weight from an odd one', () => {
    assert.equal(target([sets(86, 12, 12, 12)])?.weight_kg, 87.5);
  });

  it('keeps fine plates someone has really used', () => {
    assert.equal(target([sets(61.25, 12, 12), sets(60, 8, 8), sets(58.75, 8, 8)])?.weight_kg, 62.5);
  });

  it('moves machines and cables by the usual stack jump', () => {
    const machine = { name: 'Leg Press (Machine)', equipment: 'machine' } as const;
    assert.equal(target([sets(100, 12, 12)], machine)?.weight_kg, 105);
    assert.ok(Math.abs((target([sets(100 * lb, 12, 12)], { ...machine, unit: 'lb' })?.weight_kg ?? 0) - 110 * lb) < 0.001);
  });

  it('moves kettlebells by a bell', () => {
    const bell = { name: 'Kettlebell Swing', equipment: 'kettlebell' } as const;
    assert.equal(target([sets(16, 12, 12)], bell)?.weight_kg, 20);
  });

  it('never goes below the bar', () => {
    assert.equal(target([sets(20, 8, 8)], { at: now - 40 * day })?.weight_kg, 20);
  });

  it('lets a lighter bar go lower', () => {
    const ez = { name: 'EZ-Bar Curl' };
    assert.equal(target([sets(20, 8, 8)], { ...ez, at: now - 40 * day })?.weight_kg, 17.5);
    assert.equal(target([sets(10, 8, 8)], { at: now - 40 * day })?.weight_kg, 10);
  });

  it('never suggests no weight at all', () => {
    const light = { name: 'Lateral Raise (Dumbbell)', equipment: 'dumbbell', at: now - 40 * day } as const;
    assert.equal(target([sets(1, 12, 12)], light)?.weight_kg, 2.5);
  });

  it('adds a bigger jump to a heavy lift', () => {
    assert.equal(target([sets(200, 12, 12, 12)])?.weight_kg, 205);
  });

  it('rounds to plates in pounds', () => {
    const result = target([sets(135 * lb, 12, 12, 12)], { unit: 'lb' });
    assert.ok(Math.abs((result?.weight_kg ?? 0) - 140 * lb) < 0.001);
  });

  it('adds reps to a bodyweight exercise, with no ceiling', () => {
    const result = target([sets(0, 20, 20)], { kind: 'bodyweight_reps' });
    assert.deepEqual(result, { weight_kg: null, reps: 21, seconds: null });
  });

  it('keeps the help on an assisted exercise, and moves only the reps', () => {
    const result = target([sets(-20, 8, 8)], { kind: 'bodyweight_reps' });
    assert.deepEqual(result, { weight_kg: -20, reps: 9, seconds: null });
  });

  it('treats added weight on a bodyweight exercise like a load', () => {
    assert.equal(target([sets(10, 12, 12)], { kind: 'bodyweight_reps' })?.weight_kg, 12.5);
  });

  it('adds five seconds to a timed exercise', () => {
    const session = [set(null, null, { seconds: 60 }), set(null, null, { seconds: 60 })];
    assert.deepEqual(target([session], { kind: 'duration' }), { weight_kg: null, reps: null, seconds: 65 });
  });
});

describe('rep range by exercise', () => {
  it('keeps heavy low reps to compound lifts', () => {
    const raise = { name: 'Lateral Raise (Dumbbell)', equipment: 'dumbbell', goal: 'strength' } as const;
    assert.equal(target([sets(10, 5, 5)], raise)?.reps, 8);
    assert.equal(target([sets(100, 4, 4)], { goal: 'strength' })?.reps, 5);
  });

  it('treats a name it doesn’t recognise as isolation', () => {
    const odd = { name: 'Zottman Thing', equipment: 'other', goal: 'strength' } as const;
    assert.equal(target([sets(10, 5, 5)], odd)?.reps, 8);
  });

  it('leaves the other goals alone', () => {
    const raise = { name: 'Lateral Raise (Dumbbell)', equipment: 'dumbbell', goal: 'fitness' } as const;
    assert.equal(target([sets(10, 5, 5)], raise)?.reps, 10);
  });
});

describe('why', () => {
  it('says what changed', () => {
    assert.equal(why([sets(60, 12, 12, 12)]), 'Add weight');
    assert.equal(why([sets(60, 8, 8, 8)]), 'One more rep');
    assert.equal(why([sets(60, 5, 5, 5)]), 'More reps');
    assert.equal(why([sets(60, 10, 8, 7)]), 'Same weight');
    assert.equal(why([sets(100, 8, 8)], { at: now - 40 * day }), 'Ease back');
  });

  it('fits exercises without a load', () => {
    const body = { kind: 'bodyweight_reps', equipment: 'bodyweight' } as const;
    assert.equal(why([sets(0, 20, 20)], body), 'One more rep');
    assert.equal(why([sets(0, 20, 12)], body), 'Same reps');
    const timed = [set(null, null, { seconds: 60 })];
    assert.equal(why([timed], { kind: 'duration', equipment: 'bodyweight' }), 'Add 5 seconds');
    assert.equal(why([timed], { kind: 'duration', equipment: 'bodyweight', at: now - 40 * day }), 'Ease back');
  });
});

describe('a break', () => {
  // Midday, so the hours either side of a day's start stay inside it.
  const today = startOfDay(Date.UTC(2026, 11, 16, 12));

  it('is more than a week since the last workout began', () => {
    assert.equal(endsBreak(null, today), false);
    assert.equal(endsBreak(addDays(today, -7), today), false);
    assert.equal(endsBreak(addDays(today, -7) + 18 * 3_600_000, today), false);
    assert.equal(endsBreak(addDays(today, -8) + 18 * 3_600_000, today), true);
    assert.equal(endsBreak(addDays(today, -30), today), true);
  });

  it('eases back every lift in the workout that ends it, however recent its own last time', () => {
    // Done three days ago, as far as this lift knows: 100 kg × 8 would usually add a rep.
    assert.equal(why([sets(100, 8, 8)]), 'One more rep');
    assert.deepEqual(target([sets(100, 8, 8)], { afterBreak: true }), { weight_kg: 90, reps: 8, seconds: null });
    const timed = [set(null, null, { seconds: 60 })];
    assert.equal(why([timed], { kind: 'duration', equipment: 'bodyweight', afterBreak: true }), 'Ease back');
  });
});

describe('setsToFill', () => {
  const row = (id: string, weight_kg: number | null, reps: number | null, more: object = {}) => ({
    id,
    tag: 'normal' as SetTag,
    weight_kg,
    reps,
    seconds: null,
    completed_at: null as number | null,
    ...more,
  });
  const goal = { weight_kg: 62.5, reps: 8, seconds: null };

  it('gives every unfinished working set', () => {
    const sets = [
      row('warm', 20, 10, { tag: 'warmup' }),
      row('done', 60, 8, { completed_at: 1 }),
      row('a', 60, 8),
      row('b', null, null, { tag: 'failure' }),
      row('drop', 40, 8, { tag: 'drop' }),
    ];
    assert.deepEqual(setsToFill(sets, goal), ['a', 'b']);
  });

  it('leaves back-off sets of a pyramid alone', () => {
    assert.deepEqual(setsToFill([row('top', 100, 5), row('a', 80, 8), row('b', 80, 8)], goal), ['top']);
  });

  it('skips the ramp-up of a pyramid and starts at the heaviest set', () => {
    assert.deepEqual(setsToFill([row('a', 60, 8), row('b', 70, 8), row('c', 80, 8)], goal), ['c']);
  });

  it('fills empty sets along with the heaviest', () => {
    assert.deepEqual(setsToFill([row('a', 80, 8), row('b', 60, 8), row('c', null, null)], goal), ['a', 'c']);
  });

  it('fills sets with nothing in them', () => {
    assert.deepEqual(setsToFill([row('a', null, null), row('b', null, null)], goal), ['a', 'b']);
  });

  it('gives nothing once the next set already matches', () => {
    assert.deepEqual(setsToFill([row('a', 62.5, 8), row('b', 60, 8)], goal), []);
  });

  it('gives nothing when every working set is done', () => {
    assert.deepEqual(setsToFill([row('a', 60, 8, { completed_at: 1 })], goal), []);
  });

  it('treats no added weight and zero alike', () => {
    assert.deepEqual(setsToFill([row('a', 0, 12)], { weight_kg: null, reps: 12, seconds: null }), []);
  });

  it('ignores the rounding of a weight typed in pounds', () => {
    assert.deepEqual(setsToFill([row('a', 63.5029, 8)], { weight_kg: 63.50293, reps: 8, seconds: null }), []);
  });
});
