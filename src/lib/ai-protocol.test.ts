import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  checkPasted,
  checkProgram,
  checkReview,
  isProgramRequest,
  isReportRequest,
  isReviewRequest,
  MAX_BESTS,
  MAX_PASTED_WORKOUTS,
  type ProgramRequest,
  type ReviewRequest,
} from './ai-protocol';

const request: ProgramRequest = {
  goal: 'muscle',
  days: 3,
  experience: 'beginner',
  exercises: [
    { name: 'Bench Press (Barbell)', muscle: 'chest', equipment: 'barbell', kind: 'weight_reps' },
    { name: 'Squat (Barbell)', muscle: 'quads', equipment: 'barbell', kind: 'weight_reps' },
    { name: 'Plank', muscle: 'abs', equipment: 'bodyweight', kind: 'duration' },
  ],
};

type Answer = {
  name: string;
  workouts: {
    name: string;
    exercises: { exercise: number; sets: number; reps: number | null; seconds: number | null; rest_seconds: number }[];
  }[];
  week: { weekday: number; workout: number }[];
};

const answer = (): Answer => ({
  name: 'Full Body',
  workouts: [
    {
      name: 'Full Body A',
      exercises: [
        { exercise: 1, sets: 3, reps: 8, seconds: null, rest_seconds: 120 },
        { exercise: 2, sets: 3, reps: null, seconds: 45, rest_seconds: 60 },
      ],
    },
    { name: 'Full Body B', exercises: [{ exercise: 0, sets: 3, reps: 10, seconds: null, rest_seconds: 90 }] },
  ],
  week: [
    { weekday: 5, workout: 0 },
    { weekday: 1, workout: 0 },
    { weekday: 3, workout: 1 },
  ],
});

describe('isProgramRequest', () => {
  test('takes a request the phone sends', () => {
    assert.equal(isProgramRequest(request), true);
  });

  test('refuses days out of range, unknown values and an empty list', () => {
    assert.equal(isProgramRequest({ ...request, days: 1 }), false);
    assert.equal(isProgramRequest({ ...request, days: 7 }), false);
    assert.equal(isProgramRequest({ ...request, days: 3.5 }), false);
    assert.equal(isProgramRequest({ ...request, goal: 'cardio' }), false);
    assert.equal(isProgramRequest({ ...request, experience: 'expert' }), false);
    assert.equal(isProgramRequest({ ...request, exercises: [] }), false);
    assert.equal(isProgramRequest({ ...request, exercises: [{ ...request.exercises[0], muscle: 'neck' }] }), false);
    assert.equal(isProgramRequest({ ...request, exercises: [{ ...request.exercises[0], name: '' }] }), false);
  });
});

describe('checkProgram', () => {
  test('takes a program, its days Monday first', () => {
    const program = checkProgram(answer(), request);
    assert.ok(program);
    assert.equal(program.name, 'Full Body');
    assert.deepEqual(
      program.week.map((d) => d.weekday),
      [1, 3, 5],
    );
  });

  test('keeps numbers within sense: rest in steps of 15 s', () => {
    const value = answer();
    value.workouts[0].exercises[0] = { exercise: 1, sets: 40, reps: 500, seconds: null, rest_seconds: 100 };
    const program = checkProgram(value, request);
    assert.deepEqual(program?.workouts[0].exercises[0], {
      exercise: 1,
      sets: 10,
      reps: 100,
      seconds: null,
      rest_seconds: 105,
    });
  });

  test('gives a timed exercise seconds and no reps, whichever it was sent', () => {
    const value = answer();
    value.workouts[0].exercises[1] = { exercise: 2, sets: 3, reps: 8, seconds: 30, rest_seconds: 60 };
    assert.deepEqual(checkProgram(value, request)?.workouts[0].exercises[1], {
      exercise: 2,
      sets: 3,
      reps: null,
      seconds: 30,
      rest_seconds: 60,
    });
  });

  test('refuses an exercise not in the list', () => {
    const value = answer();
    value.workouts[1].exercises[0].exercise = 3;
    assert.equal(checkProgram(value, request), null);
  });

  test('refuses a day planned twice, or other than the days asked for', () => {
    const twice = answer();
    twice.week[1].weekday = 5;
    assert.equal(checkProgram(twice, request), null);
    const short = answer();
    short.week.pop();
    assert.equal(checkProgram(short, request), null);
  });

  test('refuses a workout no day is for', () => {
    const value = answer();
    value.week[2].workout = 0;
    assert.equal(checkProgram(value, request), null);
  });

  test('refuses an exercise without reps', () => {
    const value = answer();
    value.workouts[1].exercises[0].reps = null;
    assert.equal(checkProgram(value, request), null);
  });

  test('refuses what isn’t a program', () => {
    assert.equal(checkProgram(null, request), null);
    assert.equal(checkProgram({ name: 'x', workouts: [], week: [] }, request), null);
  });
});

const reviewRequest: ReviewRequest = {
  goal: 'muscle',
  unit: 'kg',
  muscles: [
    { muscle: 'chest', done: 12, planned: 12 },
    { muscle: 'hamstrings', done: 4.5, planned: 6 },
  ],
  stalls: [{ exercise: 0, bests: [100, 104, 103, 104] }],
  missed: [4],
  templates: [
    {
      name: 'Upper',
      exercises: [
        { exercise: 0, sets: 4, reps: 8 },
        { exercise: 3, sets: 2, reps: null },
      ],
    },
    { name: 'Lower', exercises: [{ exercise: 1, sets: 3, reps: 10 }] },
  ],
  schedule: [
    { weekday: 1, template: 0 },
    { weekday: 4, template: 1 },
  ],
  exercises: [
    { name: 'Bench Press (Barbell)', muscle: 'chest', equipment: 'barbell', kind: 'weight_reps' },
    { name: 'Lying Leg Curl (Machine)', muscle: 'hamstrings', equipment: 'machine', kind: 'weight_reps' },
    { name: 'Incline Bench Press (Dumbbell)', muscle: 'chest', equipment: 'dumbbell', kind: 'weight_reps' },
    { name: 'Plank', muscle: 'abs', equipment: 'bodyweight', kind: 'duration' },
  ],
};

describe('review requests', () => {
  test('takes a whole request and refuses a broken one', () => {
    assert.equal(isReviewRequest(reviewRequest), true);
    assert.equal(isReviewRequest({ ...reviewRequest, unit: 'stone' }), false);
    assert.equal(isReviewRequest({ ...reviewRequest, stalls: [{ exercise: 9, bests: [1] }] }), false);
    assert.equal(isReviewRequest({ ...reviewRequest, schedule: [{ weekday: 1, template: 2 }] }), false);
    assert.equal(isReviewRequest({ ...reviewRequest, muscles: [{ muscle: 'biceps', done: 1, planned: null }] }), false);
  });

  test('takes a lift stalled for eight weeks, trained every day', () => {
    const bests = (n: number) => ({ ...reviewRequest, stalls: [{ exercise: 0, bests: Array(n).fill(104) }] });
    assert.equal(isReviewRequest(bests(24)), true);
    assert.equal(isReviewRequest(bests(56)), true);
    assert.equal(isReviewRequest(bests(MAX_BESTS + 1)), false);
  });
});

describe('checkReview', () => {
  const change = (c: Record<string, unknown>) => ({
    template: null,
    exercise: null,
    to: null,
    sets: null,
    from: null,
    reason: 'Hamstrings 4.5 sets a week, under 10–14',
    ...c,
  });

  test('keeps changes that make sense, with their reasons', () => {
    const review = checkReview(
      {
        changes: [
          change({ kind: 'add_sets', template: 1, exercise: 1, sets: 2 }),
          change({ kind: 'swap', template: 0, exercise: 0, to: 2, reason: 'Bench Press best 104 kg for 4 sessions' }),
          change({ kind: 'move_day', from: 4, to: 5, reason: 'Thursday missed two weeks running' }),
        ],
      },
      reviewRequest,
    );
    assert.deepEqual(review?.changes, [
      { kind: 'add_sets', template: 1, exercise: 1, sets: 2, reason: 'Hamstrings 4.5 sets a week, under 10–14' },
      { kind: 'swap', template: 0, exercise: 0, to: 2, reason: 'Bench Press best 104 kg for 4 sessions' },
      { kind: 'move_day', from: 4, to: 5, reason: 'Thursday missed two weeks running' },
    ]);
  });

  test('leaves out a reason quoting a number the facts don’t hold', () => {
    const review = checkReview(
      { changes: [change({ kind: 'add_sets', template: 1, exercise: 1, sets: 1, reason: 'Hamstrings at 7 sets' })] },
      reviewRequest,
    );
    assert.equal(review, null);
    // "1RM" isn't a number it quotes.
    const named = checkReview(
      { changes: [change({ kind: 'swap', template: 0, exercise: 0, to: 2, reason: 'Bench 1RM stuck at 104 kg' })] },
      reviewRequest,
    );
    assert.equal(named?.changes.length, 1);
  });

  test('leaves out what names nothing, overreaches, or swaps to another muscle', () => {
    const bad = [
      change({ kind: 'add_sets', template: 5, exercise: 1, sets: 1 }),
      change({ kind: 'add_sets', template: 1, exercise: 0, sets: 1 }),
      change({ kind: 'add_sets', template: 1, exercise: 1, sets: 3 }),
      change({ kind: 'remove_sets', template: 0, exercise: 3, sets: 2 }),
      change({ kind: 'swap', template: 0, exercise: 0, to: 1 }),
      change({ kind: 'swap', template: 0, exercise: 0, to: 3 }),
      change({ kind: 'move_day', from: 2, to: 3 }),
      change({ kind: 'move_day', from: 4, to: 1 }),
    ];
    for (const one of bad) assert.equal(checkReview({ changes: [one] }, reviewRequest), null, JSON.stringify(one));
    const good = change({ kind: 'add_sets', template: 1, exercise: 1, sets: 2 });
    assert.equal(checkReview({ changes: [...bad, good] }, reviewRequest)?.changes.length, 1);
  });

  test('tells nothing to change from changes that don’t hold up', () => {
    assert.deepEqual(checkReview({ changes: [] }, reviewRequest), { changes: [] });
    assert.equal(checkReview({ changes: [change({ kind: 'dance' })] }, reviewRequest), null);
  });

  test('keeps three at most, and one change to each exercise', () => {
    const review = checkReview(
      {
        changes: [
          change({ kind: 'add_sets', template: 1, exercise: 1, sets: 1 }),
          change({ kind: 'add_sets', template: 1, exercise: 1, sets: 2 }),
          change({ kind: 'remove_sets', template: 0, exercise: 0, sets: 1 }),
          change({ kind: 'move_day', from: 4, to: 5 }),
          change({ kind: 'move_day', from: 1, to: 2 }),
        ],
      },
      reviewRequest,
    );
    assert.deepEqual(
      review?.changes.map((c) => c.kind),
      ['add_sets', 'remove_sets', 'move_day'],
    );
  });

  test('adds an exercise only for a muscle short in both what was done and what’s planned', () => {
    const added = change({ kind: 'add_exercise', template: 1, exercise: 1, sets: 3, reps: 12 });
    // Leg curls are already in Lower; Upper hasn't got them, and hamstrings are short.
    assert.equal(checkReview({ changes: [added] }, reviewRequest), null);
    const toUpper = { ...added, template: 0 };
    assert.deepEqual(checkReview({ changes: [toUpper] }, reviewRequest)?.changes, [
      {
        kind: 'add_exercise',
        template: 0,
        exercise: 1,
        sets: 3,
        reps: 12,
        reason: 'Hamstrings 4.5 sets a week, under 10–14',
      },
    ]);
    // Chest is in range; too many sets; a timed exercise.
    const chest = { ...toUpper, template: 1, exercise: 2, reason: 'Chest' };
    assert.equal(checkReview({ changes: [chest, { ...toUpper, sets: 5 }, { ...toUpper, exercise: 3 }] }, reviewRequest), null);
  });

  test('is null for what isn’t a review', () => {
    assert.equal(checkReview(null, reviewRequest), null);
    assert.equal(checkReview({ changes: 'none' }, reviewRequest), null);
  });
});

describe('checkPasted', () => {
  const set = { count: 3, tag: 'normal', reps: 8, reps_high: null, seconds: null, weight: null, unit: null, percent: null };
  const bench = { line: 'Bench 3x8', exercise: 0, sets: [set], rest_seconds: null, superset: null, note: null, doubt: null };
  const workout = (name: string, exercises: unknown[] = [bench]) => ({ name, exercises });
  const written = (workouts: unknown[], week: { weekday: number; workout: number }[] = []) =>
    checkPasted({ name: 'Plan', workouts, week }, { unit: 'kg', exercises: reviewRequest.exercises })!;

  test('leaves out a day with nothing to log, and keeps the others on their days', () => {
    const program = written(
      [workout('Push'), workout('Rest', []), workout('Pull'), workout('Legs')],
      [
        { weekday: 1, workout: 0 },
        { weekday: 2, workout: 1 },
        { weekday: 3, workout: 2 },
        { weekday: 5, workout: 3 },
      ],
    );
    assert.deepEqual(
      program.week.map((d) => [d.weekday, program.workouts[d.workout].name]),
      [
        [1, 'Push'],
        [3, 'Pull'],
        [5, 'Legs'],
      ],
    );
    // The phone checks what the server checked, and finds it the same.
    assert.deepEqual(checkPasted(program, { unit: 'kg', exercises: reviewRequest.exercises }), program);
  });

  test('says there were more than it keeps, days with nothing to log aside', () => {
    const seven = Array.from({ length: MAX_PASTED_WORKOUTS }, (_, i) => workout(`Day ${i + 1}`));
    assert.equal('more' in written([...seven, workout('Rest', [])]), false);
    const more = written([...seven, workout('Day 8')]);
    assert.deepEqual([more.workouts.length, more.more], [MAX_PASTED_WORKOUTS, true]);
    assert.equal(checkPasted(more, { unit: 'kg', exercises: reviewRequest.exercises })?.more, true);
  });
});

describe('isReportRequest', () => {
  const answer = { name: 'Upper Lower', workouts: [] };

  test('takes a report of any kind, for any reason, with the answer as shown', () => {
    assert.equal(isReportRequest({ kind: 'program', reason: 'offensive', answer }), true);
    assert.equal(isReportRequest({ kind: 'review', reason: 'unsafe', answer: [{ title: 'Upper A', reason: 'x' }] }), true);
    assert.equal(isReportRequest({ kind: 'paste', reason: 'other', answer }), true);
  });

  test('refuses an unknown kind or reason, or no answer', () => {
    assert.equal(isReportRequest({ kind: 'chat', reason: 'other', answer }), false);
    assert.equal(isReportRequest({ kind: 'program', reason: 'boring', answer }), false);
    assert.equal(isReportRequest({ kind: 'program', reason: 'other' }), false);
    assert.equal(isReportRequest({ kind: 'program', reason: 'other', answer: null }), false);
    assert.equal(isReportRequest({ kind: 'program', reason: 'other', answer: 'text' }), false);
    assert.equal(isReportRequest(null), false);
    assert.equal(isReportRequest([]), false);
  });
});
