import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { briefWords, changeWords, liftChange, setAmount, showExercise, shownReview, showWorkout, wordText } from './workout-review';
import type { BriefSentence, ReviewedSet } from './workout-review-protocol';

const set = (weight: number | null, reps: number | null, seconds: number | null = null): ReviewedSet => ({ weight, reps, seconds });
const lift = (now: ReviewedSet[], before: ReviewedSet[] | null, kind: 'weight_reps' | 'duration' = 'weight_reps') => ({
  kind,
  unit: 'kg' as const,
  sets: now.map((s) => ({ ...s, rest: null, pulse: null })),
  before: before ? [{ days: 7, rest: null, sets: before }] : [],
});

describe('liftChange', () => {
  test('says the weight first, then the reps', () => {
    assert.deepEqual(liftChange(lift([set(80, 8)], [set(77.5, 8)])), { text: '+2.5 kg', better: true });
    assert.deepEqual(liftChange(lift([set(30, 10), set(30, 6)], [set(30, 10), set(30, 11)])), { text: '−5 reps', better: false });
    assert.deepEqual(liftChange(lift([set(null, 9)], [set(null, 8)])), { text: '+1 rep', better: true });
    assert.deepEqual(liftChange(lift([set(80, 8)], [set(80, 8)])), { text: 'Same', better: null });
    assert.deepEqual(liftChange(lift([set(80, 8)], null)), { text: 'First time', better: null });
  });

  test('says how much longer a hold was', () => {
    assert.deepEqual(liftChange(lift([set(null, null, 75)], [set(null, null, 60)], 'duration')), { text: '+0:15', better: true });
  });
});

describe('briefWords', () => {
  const brief: BriefSentence[] = [
    {
      exercise: 0,
      parts: [
        { text: 'Bench went up to 80 kg', kind: 'fact' },
        { text: ', and', kind: 'joining' },
        { text: 'held four sets.', kind: 'fact' },
      ],
    },
    { exercise: 1, parts: [{ text: 'Next time,', kind: 'joining' }, { text: 'rest 1:30.', kind: 'next' }] },
  ];
  const words = briefWords(brief);

  test('keeps a number with what it counts, and punctuation with its word', () => {
    assert.deepEqual(words.map(wordText), ['Bench', 'went', 'up', 'to', '80\u00A0kg,', 'and', 'held', 'four', 'sets.', 'Next', 'time,', 'rest', '1:30.']);
  });

  test('knows each word’s kind and sentence', () => {
    assert.deepEqual(words[4].pieces.map((p) => p.kind), ['fact', 'fact', 'joining']);
    assert.deepEqual(words.map((w) => w.sentence), [...Array(9).fill(0), ...Array(4).fill(1)]);
    assert.equal(words[11].pieces[0].kind, 'next');
  });

  test('goes in a report as it reads, by the names of its exercises', () => {
    const exercises = ['Bench Press', 'Row'].map((name) => ({ id: name, name, template_exercise_id: null }));
    const changes = [{ kind: 'rest' as const, exercise: 1, to: 90 }];
    assert.deepEqual(shownReview({ review: { sentences: brief, changes }, exercises, from: [120] }), {
      sentences: [
        { text: 'Bench went up to 80\u00A0kg, and held four sets.', exercise: 'Bench Press' },
        { text: 'Next time, rest 1:30.', exercise: 'Row' },
      ],
      changes: [{ kind: 'rest', exercise: 'Row', from: 120, to: 90 }],
    });
  });
});

describe('the body', () => {
  test('turns to where an exercise’s muscles are, lifts with scenes of their own too', () => {
    const figure = (name: string, muscle: Parameters<typeof showExercise>[0]['muscle']) => showExercise({ name, muscle }).figure;
    assert.equal(figure('Bench Press (Barbell)', 'chest'), 'front');
    assert.equal(figure('Bent-Over Row (Barbell)', 'back'), 'back');
    assert.equal(figure('Plank', 'abs'), 'front');
    assert.equal(figure('Leg Extension (Machine)', 'quads'), 'legs');
    assert.equal(figure('Leg Curl (Machine)', 'hamstrings'), 'legsback');
  });

  test('shows a whole workout from the side most of it is on', () => {
    assert.equal(showWorkout([{ name: 'Lat Pulldown (Cable)', muscle: 'back', sets: 4 }, { name: 'Bicep Curl (Dumbbell)', muscle: 'biceps', sets: 1 }]).figure, 'back');
    assert.equal(showWorkout([{ name: 'Bench Press (Barbell)', muscle: 'chest', sets: 4 }]).figure, 'front');
    assert.equal(showWorkout([]).figure, 'front');
  });
});

test('a change says what it was and what it will be', () => {
  assert.deepEqual(changeWords('rest', 'Incline Press', 90, 120), { title: 'Incline Press rest', from: '1:30', to: '2:00' });
  assert.deepEqual(changeWords('sets', 'Lateral Raise', 3, 4), { title: 'Lateral Raise', from: '3 sets', to: '4 sets' });
  assert.equal(setAmount({ reps: null, seconds: 45 }), '0:45');
  assert.equal(setAmount({ reps: 8, seconds: null }), '8');
});
