/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { programSentence, weekFacts, weekSentences, type Part } from './ai-sentences';
import type { WeekReview } from './review';

const text = (parts: Part[]) => parts.map((p) => p.text).join('');
const strong = (parts: Part[]) => parts.filter((p) => p.strong).map((p) => p.text);

describe('programSentence', () => {
  it('says what was asked, the answers strong', () => {
    const parts = programSentence('strength', 4, 'intermediate', ['barbell', 'dumbbell', 'machine', 'cable', 'other']);
    assert.equal(
      text(parts),
      'A strength program, four days a week, for an intermediate lifter with a barbell, dumbbells, machines and cables.',
    );
    assert.deepEqual(strong(parts), [
      'strength',
      'four days',
      'intermediate lifter',
      'a barbell',
      'dumbbells',
      'machines',
      'cables',
    ]);
  });

  it('calls everything a full gym', () => {
    assert.equal(
      text(
        programSentence('strength', 5, 'advanced', [
          'barbell',
          'dumbbell',
          'machine',
          'cable',
          'kettlebell',
          'bodyweight',
          'band',
        ]),
      ),
      'A strength program, five days a week, for an advanced lifter with a full gym.',
    );
  });

  it('reads for a beginner with one thing, or nothing', () => {
    assert.equal(
      text(programSentence('muscle', 3, 'beginner', ['bodyweight'])),
      'A muscle-building program, three days a week, for a beginner with bodyweight.',
    );
    assert.equal(
      text(programSentence('fitness', 2, 'advanced', [])),
      'A fitness program, two days a week, for an advanced lifter.',
    );
  });
});

describe('weekSentences', () => {
  const week: WeekReview = {
    flagged: true,
    off: ['hamstrings'],
    workouts: 4,
    sets: 41,
    request: {
      goal: 'muscle',
      unit: 'kg',
      muscles: [
        { muscle: 'chest', done: 12, planned: 12 },
        { muscle: 'hamstrings', done: 4.5, planned: 6 },
      ],
      stalls: [{ exercise: 0, bests: [100, 104, 103, 104] }],
      missed: [4],
      templates: [],
      schedule: [],
      exercises: [{ name: 'Bench Press (Barbell)', muscle: 'chest', equipment: 'barbell', kind: 'weight_reps' }],
    },
    templateIds: [],
    exerciseIds: [],
  };

  it('tells the week: what was done, then what’s off, stalled and missed', () => {
    assert.deepEqual(weekSentences(week).map(text), [
      '4 workouts, 41 working sets.',
      'Hamstrings got 4.5 sets, short of 10.',
      'Bench Press (Barbell) hasn’t passed 104 kg in three sessions.',
      'Thursday was missed two weeks running.',
    ]);
  });

  it('says the same in a few words each, for the paywall', () => {
    assert.deepEqual(weekFacts(week), ['Hamstrings · 4.5 of 10–14', 'Bench Press (Barbell) stalled', 'Thursday missed']);
    assert.equal(weekFacts(week, 1).length, 1);
  });

  it('keeps to the most asked for, and leaves out counts a kept review lacks', () => {
    const { workouts, sets, ...older } = week;
    assert.equal(
      weekSentences(older as WeekReview)[0]
        .map((p) => p.text)
        .join(''),
      'Hamstrings got 4.5 sets, short of 10.',
    );
    assert.equal(weekSentences(week, 2).length, 2);
    assert.ok(workouts && sets);
  });
});
