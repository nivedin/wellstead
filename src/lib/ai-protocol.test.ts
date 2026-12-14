import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { checkProgram, isProgramRequest, type ProgramRequest } from './ai-protocol';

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
