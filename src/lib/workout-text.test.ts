/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { workoutText } from './workout-text';

describe('workoutText', () => {
  it('lists each exercise with its labelled sets', () => {
    const start = new Date(2026, 9, 27, 18, 0).getTime();
    const text = workoutText(
      {
        name: 'Push A',
        started_at: start,
        ended_at: start + 56 * 60_000,
        exercises: [
          {
            exercise: { name: 'Bench Press (Barbell)', kind: 'weight_reps' },
            sets: [
              { tag: 'warmup', weight_kg: 40, reps: 10, seconds: null },
              { tag: 'normal', weight_kg: 80, reps: 5, seconds: null },
            ],
          },
          {
            exercise: { name: 'Plank', kind: 'duration' },
            sets: [{ tag: 'normal', weight_kg: null, reps: null, seconds: 60 }],
          },
        ],
      },
      'kg',
    );
    const lines = text.split('\n');
    assert.equal(lines[0], 'Push A');
    assert.match(lines[1], / · 56min$/);
    assert.deepEqual(lines.slice(2), [
      '',
      'Bench Press (Barbell)',
      'W  40 kg × 10',
      '1  80 kg × 5',
      '',
      'Plank',
      '1  1:00',
    ]);
  });
});
