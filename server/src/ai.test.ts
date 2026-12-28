import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import { changeKinds, checkPasted, type PasteRequest, type ProgramRequest, type ReviewRequest } from '../../src/lib/ai-protocol';
import type { PhotoRequest } from '../../src/lib/photo-protocol';
import { aiKinds, PLUS_MONTHLY, REVIEWS_MONTHLY } from '../../src/lib/plus-protocol';
import type { WorkoutReviewRequest } from '../../src/lib/workout-review-protocol';
import {
  buildProgram,
  forgetMarks,
  pastePrompt,
  programPrompt,
  photoPrompt,
  readPasted,
  readPhoto,
  release,
  reserve,
  reviewPrompt,
  reviewSchema,
  reviewTraining,
  reviewWorkout,
  workoutReviewPrompt,
  type Ask,
  type Effort,
  type Prompt,
} from './ai';
import { plusStatus } from './plus';
import { migratedD1, type TestDb } from './test-d1';

const NOW = Date.UTC(2026, 11, 14);
const DAY = 24 * 60 * 60 * 1000;

const request: ProgramRequest = {
  goal: 'strength',
  days: 2,
  experience: 'intermediate',
  exercises: [
    { name: 'Deadlift (Barbell)', muscle: 'back', equipment: 'barbell', kind: 'weight_reps' },
    { name: 'Plank', muscle: 'abs', equipment: 'bodyweight', kind: 'duration' },
  ],
};

const program = {
  name: 'Full Body',
  workouts: [{ name: 'Full Body', exercises: [{ exercise: 0, sets: 3, reps: 5, seconds: null, rest_seconds: 180 }] }],
  week: [
    { weekday: 1, workout: 0 },
    { weekday: 4, workout: 0 },
  ],
};

let db: TestDb;

function addAccount(id: string) {
  db.raw
    .prepare(
      `INSERT INTO account (id, google_sub, email, name, given_name, photo, created_at, updated_at)
       VALUES (?, ?, '', '', '', NULL, ?, ?)`,
    )
    .run(id, `none:${id}`, NOW, NOW);
}

const count = () => (db.raw.prepare('SELECT COUNT(*) AS n FROM ai_request').get() as { n: number }).n;

/** Gives the account Plus until `until`, as Apple confirmed it. */
function subscribe(account: string, until: number) {
  db.raw
    .prepare(
      `INSERT INTO subscription (original_transaction_id, account_id, product_id, environment, active_until, renews, checked_at)
       VALUES (?, ?, 'dailygoals.plus.yearly', 'Production', ?, 1, ?)`,
    )
    .run(`1000${account.charCodeAt(0)}`, account, until, NOW);
}

beforeEach(() => {
  db = migratedD1();
  addAccount('a');
  addAccount('b');
});

describe('reserve', () => {
  test('an account without a plan has one free request of each kind', async () => {
    assert.equal(typeof (await reserve(db, 'a', 'program', NOW)), 'number');
    assert.equal(await reserve(db, 'a', 'program', NOW), 'no_allowance');
    assert.equal(typeof (await reserve(db, 'a', 'review', NOW)), 'number');
    assert.equal(typeof (await reserve(db, 'b', 'program', NOW)), 'number');
  });

  test('a request given back can be made again', async () => {
    const id = await reserve(db, 'a', 'program', NOW);
    assert.equal(typeof id, 'number');
    await release(db, id as number);
    assert.equal(typeof (await reserve(db, 'a', 'program', NOW)), 'number');
  });

  test('with Plus, twenty a month of any kind but AI Review, the free tries aside', async () => {
    subscribe('a', NOW + DAY);
    const shared = aiKinds.filter((kind) => kind !== 'workout');
    for (let i = 0; i < PLUS_MONTHLY; i++) {
      assert.equal(typeof (await reserve(db, 'a', shared[i % shared.length], NOW)), 'number', `request ${i + 1}`);
    }
    assert.equal(await reserve(db, 'a', 'paste', NOW), 'month_limit');
    // The free tries didn't count, and were used up by the requests of each kind.
    assert.equal(count(), PLUS_MONTHLY);
  });

  test('with Plus, AI Review has thirty a month of its own, whatever else was used', async () => {
    subscribe('a', NOW + DAY);
    for (let i = 0; i < REVIEWS_MONTHLY; i++) {
      assert.equal(typeof (await reserve(db, 'a', 'workout', NOW)), 'number', `review ${i + 1}`);
    }
    assert.equal(await reserve(db, 'a', 'workout', NOW), 'month_limit');
    for (let i = 0; i < PLUS_MONTHLY; i++) assert.equal(typeof (await reserve(db, 'a', 'photo', NOW)), 'number');
    assert.equal(await reserve(db, 'a', 'photo', NOW), 'month_limit');
  });

  test('without Plus, a photo and an AI Review each have a free try, then the paywall', async () => {
    for (const kind of ['photo', 'workout'] as const) {
      assert.equal(typeof (await reserve(db, 'a', kind, NOW)), 'number');
      assert.equal(await reserve(db, 'a', kind, NOW), 'no_allowance');
    }
  });

  test('Plus’s requests come back at the start of each month, UTC', async () => {
    const lastDay = Date.UTC(2026, 10, 30, 23, 59);
    subscribe('a', Date.UTC(2027, 0, 1));
    for (let i = 0; i < PLUS_MONTHLY; i++) await reserve(db, 'a', 'review', lastDay);
    assert.equal(await reserve(db, 'a', 'review', lastDay), 'month_limit');
    assert.equal(typeof (await reserve(db, 'a', 'review', Date.UTC(2026, 11, 1))), 'number');
  });

  test('a free try used before Plus doesn’t count against the month', async () => {
    await reserve(db, 'a', 'program', NOW);
    subscribe('a', NOW + DAY);
    for (let i = 0; i < PLUS_MONTHLY; i++) {
      assert.equal(typeof (await reserve(db, 'a', 'program', NOW)), 'number');
    }
  });

  test('once Plus runs out, a kind used with it has no free try left', async () => {
    subscribe('a', NOW + DAY);
    await reserve(db, 'a', 'review', NOW);
    const later = NOW + 2 * DAY;
    assert.equal(await reserve(db, 'a', 'review', later), 'no_allowance');
    assert.equal(typeof (await reserve(db, 'a', 'program', later)), 'number');
  });

  test('goes with the account', async () => {
    await reserve(db, 'a', 'program', NOW);
    db.raw.prepare('DELETE FROM account WHERE id = ?').run('a');
    assert.equal(count(), 0);
  });

  test('none for an account Claude is turned off for, Plus or not, and none counted', async () => {
    subscribe('a', NOW + DAY);
    db.raw.prepare('UPDATE account SET ai_blocked_at = ? WHERE id IN (?, ?)').run(NOW, 'a', 'b');
    for (const kind of aiKinds) {
      assert.equal(await reserve(db, 'a', kind, NOW), 'blocked');
      assert.equal(await reserve(db, 'b', kind, NOW), 'blocked');
    }
    assert.equal(count(), 0);
    // Turned back on, its requests are all there.
    db.raw.prepare('UPDATE account SET ai_blocked_at = NULL WHERE id = ?').run('a');
    assert.equal(typeof (await reserve(db, 'a', 'program', NOW)), 'number');
  });
});

describe('the same request again', () => {
  const HOUR = 60 * 60 * 1000;
  const others: ProgramRequest = { ...request, days: 3 };
  const ask: Ask = async () => program;
  const left = async (account = 'a') => (await plusStatus(db, account, NOW)).left;

  test('is the one already counted, for a day, as after a lost connection', async () => {
    assert.equal((await buildProgram(db, ask, 'a', request, NOW)).ok, true);
    assert.equal((await buildProgram(db, ask, 'a', request, NOW + 23 * HOUR)).ok, true);
    assert.equal(count(), 1);
    // Another one is another, and so is this one a day on.
    assert.deepEqual(await buildProgram(db, ask, 'a', others, NOW), { ok: false, reason: 'no_allowance' });
    assert.deepEqual(await buildProgram(db, ask, 'a', request, NOW + 24 * HOUR), { ok: false, reason: 'no_allowance' });
  });

  test('is asked for four times at most', async () => {
    for (let i = 0; i < 4; i++) assert.equal((await buildProgram(db, ask, 'a', request, NOW)).ok, true, `time ${i + 1}`);
    assert.deepEqual(await buildProgram(db, ask, 'a', request, NOW), { ok: false, reason: 'no_allowance' });
  });

  test('counts once with Plus too, then as another', async () => {
    subscribe('a', NOW + 2 * DAY);
    for (let i = 0; i < 4; i++) await buildProgram(db, ask, 'a', request, NOW);
    assert.equal(await left(), PLUS_MONTHLY - 1);
    await buildProgram(db, ask, 'a', request, NOW);
    assert.equal(await left(), PLUS_MONTHLY - 2);
  });

  test('counts once when it comes twice at once, as two taps send it', async () => {
    subscribe('b', NOW + DAY);
    for (const account of ['a', 'b']) {
      const both = await Promise.all([1, 2].map(() => buildProgram(db, ask, account, request, NOW)));
      assert.deepEqual(both.map((r) => r.ok), [true, true], account);
    }
    assert.equal(count(), 2);
    assert.equal(await left('b'), PLUS_MONTHLY - 1);
  });

  test('is one account’s own, and of its kind', async () => {
    await buildProgram(db, ask, 'a', request, NOW);
    await buildProgram(db, ask, 'b', request, NOW);
    assert.equal(count(), 2);
    assert.equal(typeof (await reserve(db, 'a', 'paste', NOW)), 'number');
  });

  test('is given back when nothing came of it', async () => {
    await buildProgram(db, ask, 'a', request, NOW);
    assert.equal((await buildProgram(db, async () => null, 'a', request, NOW)).ok, false);
    assert.equal(count(), 0);
  });

  test('of a workout is the same whatever heart rate has come since', async () => {
    const again: WorkoutReviewRequest = {
      ...workout,
      heart: { average: 121, highest: 160 },
      exercises: workout.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, pulse: 99 })) })),
    };
    assert.equal((await reviewWorkout(db, async () => brief, 'a', workout, NOW)).ok, true);
    assert.equal((await reviewWorkout(db, async () => brief, 'a', again, NOW)).ok, true);
    assert.equal(count(), 1);
  });

  test('is told by a mark that says nothing of it, let go after a day', async () => {
    await buildProgram(db, ask, 'a', request, NOW);
    const mark = () => (db.raw.prepare('SELECT mark FROM ai_request').get() as { mark: string | null }).mark;
    assert.match(mark()!, /^[0-9a-f]{64}$/);
    await forgetMarks(db, NOW + 23 * HOUR);
    assert.notEqual(mark(), null);
    await forgetMarks(db, NOW + 24 * HOUR);
    assert.equal(mark(), null);
    // Still counted.
    assert.deepEqual(await buildProgram(db, ask, 'a', request, NOW + 24 * HOUR), { ok: false, reason: 'no_allowance' });
  });
});

describe('buildProgram', () => {
  test('answers with the program and counts it', async () => {
    const result = await buildProgram(db, async () => program, 'a', request, NOW);
    assert.equal(result.ok, true);
    assert.equal(result.ok && result.value.name, 'Full Body');
    assert.equal(count(), 1);
  });

  test('asks at medium effort first', async () => {
    const asked: Effort[] = [];
    await buildProgram(db, async (_s, _p, _schema, effort) => (asked.push(effort), program), 'a', request, NOW);
    assert.deepEqual(asked, ['medium']);
  });

  test('asks again at high effort when medium’s answer isn’t a program', async () => {
    const asked: Effort[] = [];
    const ask: Ask = async (_s, _p, _schema, effort) => {
      asked.push(effort);
      return effort === 'high' ? program : { ...program, week: [] };
    };
    const result = await buildProgram(db, ask, 'a', request, NOW);
    assert.equal(result.ok, true);
    assert.deepEqual(asked, ['medium', 'high']);
    assert.equal(count(), 1);
  });

  test('doesn’t count it when neither answer is a program', async () => {
    const result = await buildProgram(db, async () => ({ ...program, week: [] }), 'a', request, NOW);
    assert.deepEqual(result, { ok: false, reason: 'no_answer' });
    assert.equal(count(), 0);
  });

  test('doesn’t count a request that failed', async () => {
    const ask: Ask = async () => {
      throw new Error('overloaded');
    };
    await assert.rejects(buildProgram(db, ask, 'a', request, NOW));
    assert.equal(count(), 0);
  });

  test('doesn’t ask once the account has none left', async () => {
    await buildProgram(db, async () => program, 'a', request, NOW);
    let asked = false;
    const result = await buildProgram(
      db,
      async () => {
        asked = true;
        return program;
      },
      'a',
      { ...request, days: 3 },
      NOW,
    );
    assert.deepEqual(result, { ok: false, reason: 'no_allowance' });
    assert.equal(asked, false);
  });
});

describe('programPrompt', () => {
  test('numbers the exercises and marks timed ones', () => {
    const prompt = programPrompt(request);
    assert.match(prompt, /^Goal: get stronger$/m);
    assert.match(prompt, /^0\. Deadlift \(Barbell\) \(back, barbell\)$/m);
    assert.match(prompt, /^1\. Plank \(abs, bodyweight, timed\)$/m);
  });
});

const reviewRequest: ReviewRequest = {
  goal: 'muscle',
  unit: 'kg',
  muscles: [
    { muscle: 'chest', done: 12, planned: 12 },
    { muscle: 'hamstrings', done: 4.5, planned: null },
  ],
  stalls: [{ exercise: 0, bests: [100, 104, 103, 104] }],
  missed: [4],
  templates: [{ name: 'Upper', exercises: [{ exercise: 0, sets: 4, reps: 8 }] }],
  schedule: [{ weekday: 4, template: 0 }],
  exercises: [
    { name: 'Bench Press (Barbell)', muscle: 'chest', equipment: 'barbell', kind: 'weight_reps' },
    { name: 'Incline Bench Press (Dumbbell)', muscle: 'chest', equipment: 'dumbbell', kind: 'weight_reps' },
  ],
};

const swap = {
  kind: 'swap',
  template: 0,
  exercise: 0,
  to: 1,
  sets: null,
  from: null,
  reason: 'Bench Press best 104 kg for 4 sessions',
};

describe('reviewTraining', () => {
  test('answers with the checked changes and counts the review, apart from programs', async () => {
    await buildProgram(db, async () => program, 'a', request, NOW);
    const result = await reviewTraining(db, async () => ({ changes: [swap] }), 'a', reviewRequest, NOW);
    assert.equal(result.ok, true);
    assert.equal(result.ok && result.value.changes.length, 1);
    assert.equal(count(), 2);
    assert.deepEqual(await reviewTraining(db, async () => ({ changes: [] }), 'a', { ...reviewRequest, missed: [] }, NOW), {
      ok: false,
      reason: 'no_allowance',
    });
  });

  test('having nothing to change is an answer; changes that don’t hold up are none, and aren’t counted', async () => {
    assert.deepEqual(await reviewTraining(db, async () => ({ changes: [] }), 'b', reviewRequest, NOW), {
      ok: true,
      value: { changes: [] },
    });
    assert.equal(count(), 1);
    const asked: Effort[] = [];
    const wrong = { ...swap, reason: 'Bench Press is 6 kg short' };
    const ask: Ask = async (_s, _p, _schema, effort) => (asked.push(effort), { changes: [wrong] });
    assert.deepEqual(await reviewTraining(db, ask, 'a', reviewRequest, NOW), { ok: false, reason: 'no_answer' });
    assert.deepEqual(asked, ['medium', 'high']);
    assert.equal(count(), 1);
  });

  test('asks again at high effort, and doesn’t count it when no answer is a review', async () => {
    const asked: Effort[] = [];
    const result = await reviewTraining(
      db,
      async (_s, _p, _schema, effort) => (asked.push(effort), 'nothing'),
      'a',
      reviewRequest,
      NOW,
    );
    assert.deepEqual(result, { ok: false, reason: 'no_answer' });
    assert.deepEqual(asked, ['medium', 'high']);
    assert.equal(count(), 0);
  });
});

describe('reviewPrompt', () => {
  test('lays out the facts, numbering exercises, templates and days', () => {
    const prompt = reviewPrompt(reviewRequest);
    assert.match(prompt, /^Goal: build muscle; each main muscle should get 10–14 working sets a week$/m);
    assert.match(prompt, /^- hamstrings: 4\.5 \/ no schedule \(under range\)$/m);
    assert.match(prompt, /^- chest: 12 \/ 12 \(in range\)$/m);
    assert.match(prompt, /^- #0 Bench Press \(Barbell\) \(chest, barbell\): 100, 104, 103, 104$/m);
    assert.match(prompt, /^Planned days missed two weeks running: Thursday \(4\)$/m);
    assert.match(prompt, /^- Thursday \(4\): template 0, Upper$/m);
    assert.match(prompt, /^- #0 Bench Press \(Barbell\) \(chest, barbell\): 4 sets × 8$/m);
    assert.match(prompt, /^- #1 Incline Bench Press \(Dumbbell\) \(chest, dumbbell\)$/m);
  });
});

describe('reviewSchema', () => {
  test('lets Claude answer with every kind of change the phone applies', () => {
    const item = (reviewSchema.properties.changes as { items: { properties: { kind: { enum: string[] } } } }).items;
    assert.deepEqual(item.properties.kind.enum, [...changeKinds]);
  });
});

const pasteRequest: PasteRequest = {
  text: 'Push\nBench 4x6-8 @ 80kg\nCable Y-Raise 3x15\nPlank 3x30s',
  unit: 'lb',
  exercises: request.exercises.concat([
    { name: 'Bench Press (Barbell)', muscle: 'chest', equipment: 'barbell', kind: 'weight_reps' },
  ]),
};

const group = (fields: Record<string, unknown>) => ({
  count: 1,
  tag: 'normal',
  reps: 6,
  reps_high: 8,
  seconds: null,
  weight: null,
  unit: null,
  percent: null,
  ...fields,
});

const line = (fields: Record<string, unknown>) => ({
  line: 'Bench',
  exercise: 2,
  sets: [group({ count: 4 })],
  rest_seconds: null,
  superset: null,
  note: null,
  doubt: null,
  ...fields,
});

const pasted = {
  name: 'Push',
  workouts: [
    {
      name: 'Push',
      exercises: [
        line({
          sets: [group({ tag: 'warmup', reps: 10, reps_high: null }), group({ count: 3, weight: 80, unit: 'kg' })],
          superset: 'A',
          note: 'RPE 8',
        }),
        line({ line: 'Cable Y-Raise', exercise: null, sets: [group({ count: 3, reps: 15, reps_high: null })] }),
        line({
          line: 'Plank',
          exercise: 1,
          sets: [group({ count: 3, reps: null, reps_high: null, seconds: 30, weight: 20 })],
          superset: 'B',
        }),
      ],
    },
  ],
  week: [],
};

describe('readPasted', () => {
  test('answers with the program, weights in kg, and counts it apart from the others', async () => {
    await reserve(db, 'a', 'program', NOW);
    const result = await readPasted(db, async () => pasted, 'a', pasteRequest, NOW);
    assert.equal(result.ok, true);
    const [bench, raise, plank] = result.ok ? result.value.workouts[0].exercises : [];
    // Groups of sets leave as one entry a set.
    assert.deepEqual(
      bench.sets.map((s) => [s.tag, s.reps, s.reps_high, s.weight_kg]),
      [
        ['warmup', 10, null, null],
        ['normal', 6, 8, 80],
        ['normal', 6, 8, 80],
        ['normal', 6, 8, 80],
      ],
    );
    assert.equal(bench.note, 'RPE 8');
    assert.deepEqual([raise.exercise, raise.line, raise.sets.length], [null, 'Cable Y-Raise', 3]);
    // A weight without a unit is in the request's: 20 lb.
    assert.deepEqual([plank.sets[0].seconds, plank.sets[0].reps, plank.sets[0].weight_kg], [30, null, 9.07]);
    // A superset of one is just an exercise.
    assert.deepEqual([bench.superset, plank.superset], [null, null]);
    assert.equal(count(), 2);
  });

  test('text that isn’t a program uses nothing', async () => {
    const result = await readPasted(db, async () => ({ name: 'Recipe', workouts: [], week: [] }), 'a', pasteRequest, NOW);
    assert.deepEqual(result, { ok: false, reason: 'not_program' });
    assert.equal(count(), 0);
  });

  test('asks at high effort, and again when an exercise is past the list', async () => {
    const asked: Effort[] = [];
    const ask: Ask = async (_s, _p, _schema, effort) => {
      asked.push(effort);
      return asked.length > 1 ? pasted : { ...pasted, workouts: [{ name: 'Push', exercises: [line({ exercise: 9 })] }] };
    };
    const result = await readPasted(db, ask, 'a', pasteRequest, NOW);
    assert.equal(result.ok, true);
    assert.deepEqual(asked, ['high', 'high']);
  });

  test('keeps only weekdays given for real workouts, once each', async () => {
    const week = [
      { weekday: 1, workout: 0 },
      { weekday: 1, workout: 0 },
      { weekday: 3, workout: 4 },
    ];
    const result = await readPasted(db, async () => ({ ...pasted, week }), 'a', pasteRequest, NOW);
    assert.deepEqual(result.ok && result.value.week, [{ weekday: 1, workout: 0 }]);
  });
});

describe('pastePrompt', () => {
  test('numbers the library, says the unit and fences the text', () => {
    const prompt = pastePrompt(pasteRequest);
    assert.match(prompt, /Weights without a unit are in lb\./);
    assert.match(prompt, /^1\. Plank \(abs, bodyweight, timed\)$/m);
    assert.match(prompt, /---\nPush\nBench 4x6-8 @ 80kg/);
  });
});

describe('checkPasted', () => {
  test('keeps supersets of two or more next to each other, and reads its own answer again the same', async () => {
    const two = {
      ...pasted,
      workouts: [{ name: 'Push', exercises: [line({ superset: 'A' }), line({ superset: 'A' }), line({ superset: 'B' })] }],
    };
    const first = checkPasted(two, pasteRequest);
    assert.deepEqual(
      first?.workouts[0].exercises.map((e) => e.superset),
      ['A', 'A', null],
    );
    assert.deepEqual(checkPasted(first, pasteRequest), first);
  });
});


const photo: PhotoRequest = {
  photo: '/9j/4AAQSkZJRg==',
  width: 1000,
  height: 2000,
  unit: 'lb',
  exercises: [
    { name: 'Bench Press (Barbell)', muscle: 'chest', equipment: 'barbell', kind: 'weight_reps' },
    { name: 'Bicep Curl (Dumbbell)', muscle: 'biceps', equipment: 'dumbbell', kind: 'weight_reps' },
  ],
};

const written = {
  line: 'Bench 3x8',
  exercise: 0,
  sets: [{ count: 3, tag: 'normal', reps: 8, reps_high: null, seconds: null, weight: 100, unit: null, percent: null }],
  rest_seconds: 90,
  superset: null,
  note: null,
  doubt: null,
  box: [100, 400, 900, 500],
  unsure: { what: 'reps', other: 6, unit: null, box: [700, 400, 900, 500] },
};
const board = {
  problem: 'none',
  name: 'Upper A',
  workouts: [{ name: 'Upper A', box: [100, 200, 500, 300], exercises: [written] }],
  week: [],
};
const blurred = { problem: 'unreadable', name: '', workouts: [], week: [] };

describe('readPhoto', () => {
  test('sends the picture before the words, and answers with places as shares of it', async () => {
    let sent: Prompt | null = null;
    const result = await readPhoto(db, async (_system, prompt) => ((sent = prompt), board), 'a', photo, NOW);
    assert.deepEqual(sent, { photo: photo.photo, text: photoPrompt(photo) });
    assert.ok(result.ok);
    const [workout] = result.value.workouts;
    assert.deepEqual(workout.box, { x: 0.1, y: 0.1, width: 0.4, height: 0.05 });
    const [bench] = workout.exercises;
    assert.deepEqual(bench.box, { x: 0.1, y: 0.2, width: 0.8, height: 0.05 });
    assert.deepEqual(bench.unsure, { what: 'reps', other: 6, box: { x: 0.7, y: 0.2, width: 0.2, height: 0.05 } });
    assert.equal(bench.sets.length, 3);
    assert.equal(bench.sets[0].weight_kg, 45.36);
    assert.equal(count(), 1);
  });

  test('one that can’t be read, or holds no workout, uses nothing and isn’t asked about twice', async () => {
    for (const reason of ['unreadable', 'not_program'] as const) {
      let asked = 0;
      const answer = { ...blurred, problem: reason };
      const result = await readPhoto(db, async () => (asked++, answer), 'a', photo, NOW);
      assert.deepEqual(result, { ok: false, reason });
      assert.equal(asked, 1);
    }
    assert.equal(count(), 0);
  });

  test('asks again at high effort when the answer makes no sense, and counts nothing when that doesn’t either', async () => {
    const efforts: Effort[] = [];
    const result = await readPhoto(db, async (_s, _p, _schema, effort) => (efforts.push(effort), null), 'a', photo, NOW);
    assert.deepEqual(result, { ok: false, reason: 'no_answer' });
    assert.deepEqual(efforts, ['medium', 'high']);
    assert.equal(count(), 0);
  });
});

const workout: WorkoutReviewRequest = {
  goal: 'muscle',
  unit: 'kg',
  name: 'Push A',
  logged: 62,
  minutes: 48,
  sets: 3,
  volume: 1920,
  exercises: [
    {
      name: 'Incline Press (Dumbbell)',
      muscle: 'chest',
      equipment: 'dumbbell',
      kind: 'weight_reps',
      unit: 'kg',
      planned: { sets: 3, rest: 90 },
      superset: false,
      sets: [
        { weight: 30, reps: 10, seconds: null, rest: null, pulse: null },
        { weight: 30, reps: 8, seconds: null, rest: 70, pulse: 138 },
        { weight: 30, reps: 6, seconds: null, rest: 70, pulse: 141 },
      ],
      before: [
        {
          days: 7,
          rest: 120,
          sets: [10, 10, 9].map((reps) => ({ weight: 30, reps, seconds: null })),
        },
      ],
    },
  ],
  before: [{ days: 7, minutes: 52, sets: 3, volume: 2070 }],
  heart: { average: 121, highest: 152 },
  changeable: true,
};
const brief = {
  sentences: [
    { exercise: 0, parts: [{ text: 'Your', kind: 'joining' }, { text: 'Incline rests fell to 1:10,', kind: 'fact' }, { text: 'and you', kind: 'joining' }, { text: 'lost five reps.', kind: 'fact' }] },
    { exercise: 0, parts: [{ text: 'Next time,', kind: 'joining' }, { text: 'rest two minutes.', kind: 'next' }] },
  ],
  changes: [{ kind: 'rest', exercise: 0, to: 120 }],
};

describe('reviewWorkout', () => {
  test('answers with the brief and its changes, and counts it apart from the week’s review', async () => {
    const result = await reviewWorkout(db, async () => brief, 'a', workout, NOW);
    assert.ok(result.ok);
    assert.deepEqual(result.value.changes, [{ kind: 'rest', exercise: 0, to: 120 }]);
    assert.equal(count(), 1);
    assert.equal(typeof (await reserve(db, 'a', 'review', NOW)), 'number');
    assert.equal(await reserve(db, 'a', 'workout', NOW), 'no_allowance');
  });

  test('a brief with a number the workout doesn’t hold is asked for again, and never shown', async () => {
    const wrong = structuredClone(brief);
    wrong.sentences[0].parts[3].text = 'lost nine reps.';
    const efforts: Effort[] = [];
    const result = await reviewWorkout(db, async (_s, _p, _schema, effort) => (efforts.push(effort), wrong), 'a', workout, NOW);
    assert.deepEqual(result, { ok: false, reason: 'no_answer' });
    assert.deepEqual(efforts, ['medium', 'high']);
    assert.equal(count(), 0);
  });
});

describe('workoutReviewPrompt', () => {
  test('spells out each set, its rest and pulse, and what it came to against last time', () => {
    const text = workoutReviewPrompt(workout);
    assert.match(text, /Workout: Push A\. Today: 48 min, 3 sets, 1920 kg lifted\./);
    assert.match(text, /Pulse: average 121, highest 152\./);
    assert.match(text, /30 kg × 8, after 1:10 rest, pulse 138 before it/);
    assert.match(text, /top weight the same; total reps −5; sets the same; rests 1:10, were 2:00/);
    assert.match(text, /7 days ago: 30 kg × 10; 30 kg × 10; 30 kg × 9 \(rests about 2:00\)/);
  });

  test('says nothing of a pulse that wasn’t sent, and asks for no changes without a template', () => {
    const quiet = structuredClone(workout);
    quiet.heart = null;
    quiet.changeable = false;
    for (const s of quiet.exercises[0].sets) s.pulse = null;
    const text = workoutReviewPrompt(quiet);
    assert.doesNotMatch(text, /pulse/i);
    assert.match(text, /can’t be changed/);
  });
});
