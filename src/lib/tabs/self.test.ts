/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { bodyMuscles, muscleProgress, type MuscleProgress } from '../muscle-progress';
import { beside, CLOSEST, figureSize, glowsOf, lastTrained, onGoal } from './self';

const progress = (sets: Partial<Record<string, number>>): MuscleProgress[] =>
  muscleProgress([], 'muscle', 0).map((p) => ({ ...p, sets: sets[p.muscle] ?? 0, done: (sets[p.muscle] ?? 0) / p.target }));
const of = (glows: number[], muscle: (typeof bodyMuscles)[number]) => glows[bodyMuscles.indexOf(muscle)];

describe('the muscles beside the body', () => {
  it('stand far enough apart to be read and tapped', () => {
    for (const side of ['left', 'right']) {
      const tops = beside.filter((b) => b.side === side).map((b) => b.at);
      tops.slice(1).forEach((top, i) => assert.ok(top - tops[i] >= CLOSEST));
    }
  });

  it('counts the ones that got there, and past it', () => {
    assert.equal(onGoal(progress({}), 10), 0);
    assert.equal(onGoal(progress({ chest: 10, back: 14, quads: 25, glutes: 9.5 }), 10), 3);
    // Calves are on the body, but not one of the six.
    assert.equal(onGoal(progress({ calves: 12 }), 10), 0);
  });
});

describe('glowsOf', () => {
  it('lights a muscle by its sets, and leaves the rest dark', () => {
    const glows = glowsOf(progress({ chest: 6, back: 24 }), null);
    assert.equal(glows.length, bodyMuscles.length);
    assert.ok(of(glows, 'chest') > 0.6 && of(glows, 'chest') < 0.7);
    assert.equal(of(glows, 'back'), 1);
    assert.equal(of(glows, 'quads'), 0);
  });

  it('lights only the one that was picked, even with nothing done', () => {
    const glows = glowsOf(progress({ chest: 6, back: 24 }), 'biceps');
    assert.equal(of(glows, 'biceps'), 0.5);
    assert.equal(glows.filter((glow) => glow > 0).length, 1);
  });

  it('has nothing to light until it knows', () => assert.deepEqual(glowsOf([], null), []));
});

describe('lastTrained', () => {
  const one = new Date(2026, 11, 26, 13).getTime();
  it('says which day it was, not how many hours have passed', () => {
    assert.equal(lastTrained(3, one), 'Trained today');
    // Eight the evening before.
    assert.equal(lastTrained(17, one), 'Trained yesterday');
    assert.equal(lastTrained(37, one), 'Trained yesterday');
    // Six in the evening, three days before.
    assert.equal(lastTrained(67, one), 'Trained 3 days ago');
  });
  it('has nothing to say of one that was never trained', () => assert.equal(lastTrained(Infinity, one), 'Not trained lately'));
});

describe('figureSize', () => {
  it('is as large as asked where there is room', () => {
    assert.equal(figureSize('7', 270, 150), 150);
    assert.equal(figureSize('214', 270, 150), 150);
  });

  it('gives way to a longer one, and to nothing at all', () => {
    const size = figureSize('1,234', 270, 150);
    assert.ok(size > 95 && size < 105);
    assert.equal(figureSize('', 270, 150), 150);
  });
});
