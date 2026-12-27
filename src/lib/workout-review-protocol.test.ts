import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  adviceOf,
  checkWorkoutReview,
  isWorkoutReviewRequest,
  sentenceText,
  type BriefPart,
  type ReviewedExercise,
  type WorkoutReview,
  type WorkoutReviewRequest,
} from './workout-review-protocol';

const sets = (weight: number, reps: number[]) => reps.map((r) => ({ weight, reps: r, seconds: null }));
const done = (weight: number, reps: number[], rest: number) =>
  sets(weight, reps).map((s, i) => ({ ...s, rest: i === 0 ? null : rest, pulse: null }));

const exercise = (over: Partial<ReviewedExercise>): ReviewedExercise => ({
  name: 'Bench Press (Barbell)',
  muscle: 'chest',
  equipment: 'barbell',
  kind: 'weight_reps',
  unit: 'kg',
  planned: { sets: 4, rest: 120 },
  superset: false,
  sets: done(80, [8, 8, 8, 8], 125),
  before: [{ days: 7, rest: 120, sets: sets(77.5, [8, 8, 8, 8]) }],
  ...over,
});

const request: WorkoutReviewRequest = {
  goal: 'muscle',
  unit: 'kg',
  name: 'Push A',
  logged: 62,
  minutes: 48,
  sets: 10,
  volume: 4360,
  exercises: [
    exercise({}),
    exercise({
      name: 'Incline Press (Dumbbell)',
      equipment: 'dumbbell',
      planned: { sets: 3, rest: 90 },
      sets: done(30, [10, 8, 6], 70),
      before: [{ days: 7, rest: 120, sets: sets(30, [10, 10, 9]) }],
    }),
    exercise({
      name: 'Lateral Raise (Dumbbell)',
      muscle: 'shoulders',
      equipment: 'dumbbell',
      planned: { sets: 3, rest: 60 },
      sets: done(10, [12, 12, 12], 80),
      before: [{ days: 28, rest: 80, sets: sets(10, [9, 9, 9]) }],
    }),
  ],
  before: [{ days: 7, minutes: 52, sets: 10, volume: 4480 }],
  heart: null,
  changeable: true,
};

/** A sentence from "*fact*", ">next<" and what's between. */
const say = (text: string, about: number | null = null) => ({
  exercise: about,
  parts: (text.match(/\*[^*]+\*|>[^<]+<|[^*><]+/g) ?? [])
    .filter((t) => t.trim())
    .map((t): BriefPart =>
      t.startsWith('*')
        ? { text: t.slice(1, -1), kind: 'fact' }
        : t.startsWith('>')
          ? { text: t.slice(1, -1), kind: 'next' }
          : { text: t, kind: 'joining' },
    ),
});
const answer = (sentences: ReturnType<typeof say>[], changes: object[] = []) => ({ sentences, changes });

/** The brief the owner approved. */
const approved = answer(
  [
    say('*Bench went up to 80 kg* and *all four sets held.*', 0),
    say('Then your *Incline rests fell to 1:10,* and you *lost five reps.*', 1),
    say('Next time, >rest two minutes< on Incline and >add a Lateral Raise set.<', 1),
  ],
  [
    { kind: 'rest', exercise: 1, to: 120 },
    { kind: 'sets', exercise: 2, to: 4 },
  ],
);

describe('checkWorkoutReview', () => {
  test('takes the approved brief, whose every number is in the workout', () => {
    const review = checkWorkoutReview(approved, request);
    assert.ok(review);
    assert.equal(review.changes.length, 2);
    assert.equal(sentenceText(review.sentences[0].parts), 'Bench went up to 80 kg and all four sets held.');
  });

  test('refuses a number the workout doesn’t hold, in figures, words or as a time', () => {
    for (const text of ['*Bench went up to 90 kg.*', '*You lost nine reps.*', '*Rests fell to 1:20 on Bench* at *3:40.*', '*Up 12% on last week.*']) {
      assert.equal(checkWorkoutReview(answer([say(text)]), request), null, text);
    }
  });

  test('takes a gain over weeks, which is worked out from the times before', () => {
    assert.ok(checkWorkoutReview(answer([say('*Lateral Raise is up from 27 reps to 36* in *four weeks.*', 2), say('>Change nothing.<')]), request));
  });

  test('a name’s own number isn’t one of the workout’s', () => {
    const named = { ...request, name: 'Day 97' };
    assert.ok(checkWorkoutReview(answer([say('*Day 97 took 48 minutes.*')]), named));
    assert.equal(checkWorkoutReview(answer([say('*Day 97 took 97 minutes.*')]), named), null);
  });

  test('a pulse can only be spoken of when it was sent', () => {
    const text = answer([say('*Your pulse was still 138* before the last set.', 1)]);
    assert.equal(checkWorkoutReview(text, request), null);
    const sent = structuredClone(request);
    sent.exercises[1].sets[2].pulse = 138;
    assert.ok(checkWorkoutReview(text, sent));
  });

  test('refuses changes that make no sense, or can’t be saved', () => {
    const advice = [say('*Bench went up.*', 0), say('Next time, >change it.<')];
    const changed = (change: object, to = request) => checkWorkoutReview(answer(advice, [change]), to);
    assert.ok(changed({ kind: 'sets', exercise: 0, to: 5 }));
    assert.equal(changed({ kind: 'sets', exercise: 0, to: 8 }), null, 'too many at once');
    assert.equal(changed({ kind: 'sets', exercise: 9, to: 5 }), null);
    assert.equal(changed({ kind: 'rest', exercise: 0, to: 100 }), null, 'not in steps of 15');
    assert.equal(changed({ kind: 'weight', exercise: 0, to: 90 }), null);
    assert.equal(changed({ kind: 'sets', exercise: 0, to: 5 }, { ...request, changeable: false }), null);
    const added = structuredClone(request);
    added.exercises[0].planned.sets = null;
    assert.equal(changed({ kind: 'rest', exercise: 0, to: 150 }, added), null, 'not in the template');
  });

  test('only the news stands out, not the words that join it', () => {
    const [first, second] = checkWorkoutReview(
      answer([say('*Then your Incline rests fell to 1:10,* *and you lost five reps.*', 1), say('>Next time,<>rest two minutes on Incline.<', 1)]),
      request,
    )!.sentences;
    assert.deepEqual(
      first.parts.map((p) => [p.kind, p.text]),
      [
        ['joining', 'Then your'],
        ['fact', 'Incline rests fell to 1:10,'],
        ['joining', 'and you'],
        ['fact', 'lost five reps.'],
      ],
    );
    assert.deepEqual(
      second.parts.map((p) => [p.kind, p.text]),
      [
        ['joining', 'Next time,'],
        ['next', 'rest two minutes on Incline.'],
      ],
    );
  });

  test('takes advice to keep to the plan, with nothing to save', () => {
    const review = checkWorkoutReview(
      answer([say('*Bench held.*', 0), say('Next time, >rest two minutes.<', 0)], [{ kind: 'rest', exercise: 0, to: 120 }]),
      request,
    );
    assert.deepEqual(review?.changes, []);
  });

  test('refuses one that runs on, says nothing, or changes things without a word', () => {
    assert.equal(checkWorkoutReview(answer([say(`*${'word '.repeat(80)}*`)]), request), null);
    assert.equal(checkWorkoutReview(answer([]), request), null);
    assert.equal(checkWorkoutReview(answer([say('Well then.')]), request), null);
    assert.equal(checkWorkoutReview(answer([say('*Bench went up.*')], [{ kind: 'sets', exercise: 0, to: 5 }]), request), null);
    assert.equal(checkWorkoutReview({ sentences: 'no' }, request), null);
  });

  test('reads its own answer again the same, as the phone does with the server’s', () => {
    const review = checkWorkoutReview(approved, request);
    assert.deepEqual(checkWorkoutReview(JSON.parse(JSON.stringify(review)), request), review);
  });
});

describe('sentenceText', () => {
  test('spaces its pieces as writing is, whatever they came with', () => {
    const parts = ['Bench went up ', ' and held', ', then', ' ', 'fell', '.'].map((text) => ({ text }));
    assert.equal(sentenceText(parts), 'Bench went up and held, then fell.');
  });
});

describe('adviceOf', () => {
  test('is what to do next time, on its own', () => {
    const review = checkWorkoutReview(approved, request) as WorkoutReview;
    assert.equal(adviceOf(review), 'Rest two minutes on Incline and add a Lateral Raise set.');
  });

  test('is nothing when there’s nothing to do', () => {
    assert.equal(adviceOf({ sentences: [say('*Bench went up.*')], changes: [] }), '');
  });
});

describe('isWorkoutReviewRequest', () => {
  test('takes what the phone sends, and nothing out of shape', () => {
    assert.ok(isWorkoutReviewRequest(request));
    assert.ok(isWorkoutReviewRequest({ ...request, heart: { average: 120, highest: 150 } }));
    assert.ok(!isWorkoutReviewRequest({ ...request, exercises: [] }));
    assert.ok(!isWorkoutReviewRequest({ ...request, heart: {} }));
    assert.ok(!isWorkoutReviewRequest({ ...request, before: Array(9).fill(request.before[0]) }));
    assert.ok(!isWorkoutReviewRequest({ ...request, exercises: [{ ...request.exercises[0], planned: null }] }));
    assert.ok(!isWorkoutReviewRequest(null));
  });
});
