/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays } from './days';
import { reviewWeek, type ReviewExercise, type ReviewInput } from './review';

// Monday 7 December 2026, local time.
const MONDAY = new Date(2026, 11, 7).getTime();

const bench: ReviewExercise = {
  id: 'bench',
  name: 'Bench Press (Barbell)',
  muscle: 'chest',
  equipment: 'barbell',
  kind: 'weight_reps',
};
const incline: ReviewExercise = {
  ...bench,
  id: 'incline',
  name: 'Incline Bench Press (Dumbbell)',
  equipment: 'dumbbell',
};
const fly: ReviewExercise = { ...bench, id: 'fly', name: 'Cable Fly', equipment: 'cable' };
const squat: ReviewExercise = {
  id: 'squat',
  name: 'Squat (Barbell)',
  muscle: 'quads',
  equipment: 'barbell',
  kind: 'weight_reps',
};

function input(over: Partial<ReviewInput> = {}): ReviewInput {
  return {
    goal: 'muscle',
    unit: 'kg',
    weekStart: MONDAY,
    week: [],
    workouts: 0,
    trainingDays: [],
    bests: [],
    schedule: new Map(),
    templates: [],
    candidates: [],
    ...over,
  };
}

const full = {
  id: 'full',
  name: 'Full Body',
  exercises: [
    { ...bench, sets: 4, reps: 8 },
    { ...squat, sets: 4, reps: 8 },
  ],
};

describe('reviewWeek', () => {
  it('counts each main muscle’s sets, helper work as half, and what the schedule plans', () => {
    const { request } = reviewWeek(
      input({
        week: [{ name: bench.name, muscle: 'chest', sets: 5 }],
        schedule: new Map([
          [1, 'full'],
          [4, 'full'],
        ]),
        templates: [full],
      }),
    );
    const chest = request.muscles.find((m) => m.muscle === 'chest');
    const shoulders = request.muscles.find((m) => m.muscle === 'shoulders');
    assert.deepEqual(chest, { muscle: 'chest', done: 5, planned: 8 });
    assert.deepEqual(shoulders, { muscle: 'shoulders', done: 2.5, planned: 4 });
    assert.equal(request.muscles.length, 6);
  });

  it('flags a muscle short in what was done and what’s planned alike, not one only missed', () => {
    const schedule = new Map([
      [1, 'full'],
      [4, 'full'],
    ]);
    // Chest is planned 8 sets: under 10 either way.
    const short = reviewWeek(input({ week: [], schedule, templates: [full] }));
    assert.ok(short.off.includes('chest'));
    // Planned enough but one day missed: that's for the missed-day rule, not a change of sets.
    const enough = { ...full, exercises: [{ ...bench, sets: 6, reps: 8 }] };
    const missed = reviewWeek(
      input({ week: [{ name: bench.name, muscle: 'chest', sets: 6 }], schedule, templates: [enough] }),
    );
    assert.ok(!missed.off.includes('chest'));
  });

  it('flags nothing without templates to change', () => {
    const review = reviewWeek(input({ week: [{ name: bench.name, muscle: 'chest', sets: 2 }] }));
    assert.equal(review.flagged, false);
  });

  it('finds a lift with no new best in its last three sessions, and offers swaps for it', () => {
    const at = (weeks: number) => addDays(MONDAY, -7 * weeks);
    const kg = [100, 104, 103, 104, 102];
    const review = reviewWeek(
      input({
        templates: [full],
        bests: kg.map((k, i) => ({ exercise_id: 'bench', at: at(4 - i), kg: k })),
        candidates: [
          { ...fly, recent: false },
          { ...incline, recent: true },
          { ...bench, recent: true },
          { ...squat, recent: true },
          // Kettlebells haven't been used lately.
          { ...bench, id: 'kb', name: 'Kettlebell Floor Press', equipment: 'kettlebell', recent: false },
        ],
      }),
    );
    assert.equal(review.flagged, true);
    assert.deepEqual(review.request.stalls, [{ exercise: 0, bests: kg }]);
    // Swaps: same muscle, equipment used lately, known exercises first; the plan's own come first in the list.
    assert.deepEqual(
      review.request.exercises.map((e) => e.name),
      [bench.name, squat.name, incline.name],
    );
    assert.deepEqual(review.exerciseIds, ['bench', 'squat', 'incline']);
  });

  it('offers exercises to add for a short muscle', () => {
    const curl: ReviewExercise = {
      id: 'curl',
      name: 'Lying Leg Curl (Machine)',
      muscle: 'hamstrings',
      equipment: 'machine',
      kind: 'weight_reps',
    };
    const review = reviewWeek(
      input({
        schedule: new Map([[1, 'full']]),
        templates: [full],
        candidates: [
          { ...curl, recent: false },
          { ...squat, recent: true },
          { ...squat, id: 'press', name: 'Leg Press (Machine)', equipment: 'machine', recent: true },
        ],
      }),
    );
    assert.ok(review.off.includes('hamstrings'));
    assert.ok(review.request.exercises.some((e) => e.name === curl.name));
  });

  it('doesn’t call a lift stalled while it still sets bests, or before it has enough sessions', () => {
    const bests = (kg: number[]) =>
      kg.map((k, i) => ({ exercise_id: 'bench', at: MONDAY - (5 - i) * 86_400_000, kg: k }));
    assert.equal(reviewWeek(input({ templates: [full], bests: bests([100, 101, 99, 103]) })).request.stalls.length, 0);
    assert.equal(reviewWeek(input({ templates: [full], bests: bests([100, 99, 98]) })).request.stalls.length, 0);
  });

  it('gives bests in pounds for someone who lifts in pounds', () => {
    const review = reviewWeek(
      input({
        unit: 'lb',
        templates: [full],
        bests: [100, 100, 100, 100].map((kg, i) => ({ exercise_id: 'bench', at: MONDAY - i * 86_400_000, kg })),
      }),
    );
    assert.deepEqual(review.request.stalls[0].bests, [220, 220, 220, 220]);
  });

  it('flags a planned day missed both this week and the week before', () => {
    const thursday = addDays(MONDAY, 3);
    const review = reviewWeek(
      input({
        schedule: new Map([
          [1, 'full'],
          [4, 'full'],
        ]),
        templates: [full],
        // Mondays trained both weeks; Thursday only the week before last, which doesn't count.
        trainingDays: [MONDAY, addDays(MONDAY, -7), addDays(thursday, -14)],
      }),
    );
    assert.deepEqual(review.request.missed, [4]);
    assert.deepEqual(review.request.schedule, [
      { weekday: 1, template: 0 },
      { weekday: 4, template: 0 },
    ]);
  });
});
