/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bodyMuscles } from '../muscle-progress';
import { besideBody, isSeen } from './beside';
import { WHOLE } from './turntable';

const all = (muscles: readonly (typeof bodyMuscles)[number][]) => muscles.map((muscle) => ({ muscle, sets: 3 }));

test('each muscle is said beside itself, on the side with room for it', () => {
  const push = besideBody(all(['shoulders', 'triceps', 'chest']), 72);
  assert.deepEqual(
    push.map(({ muscle, side }) => [muscle, side]),
    [
      ['shoulders', 'left'],
      ['chest', 'right'],
      ['triceps', 'left'],
    ],
  );
  assert.ok(Math.abs(push[2].at - 190) < 20);
});

test('all of them have room, and none is over another', () => {
  const placed = besideBody(all(bodyMuscles), 72);
  assert.equal(placed.length, bodyMuscles.length);
  for (const side of ['left', 'right'] as const) {
    const down = placed.filter((one) => one.side === side).map(({ at }) => at);
    down.forEach((at, i) => assert.ok(i === 0 || at - down[i - 1] >= 72, `${side} ${down}`));
    assert.ok(down[0] > 40 && down[down.length - 1] < WHOLE.height - 40, `${down}`);
  }
});

test('a muscle is seen from its own side, and the arms from both', () => {
  assert.ok(isSeen('chest', false) && !isSeen('chest', true));
  assert.ok(!isSeen('back', false) && isSeen('back', true));
  assert.ok(isSeen('triceps', false) && isSeen('triceps', true));
});
