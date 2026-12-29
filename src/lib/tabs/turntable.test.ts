import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { bodyMuscles } from '../muscle-progress';
import { standOf } from './stand';
import {
  ALL,
  awayIn,
  FOURS,
  LIT,
  muscleAt,
  NUMBERS,
  PART,
  placeIn,
  PROFILE,
  readTurntable,
  rowsAt,
  STAGE,
  TURNED,
  WAVES,
  WHOLE,
  withoutDisc,
  WORKOUT,
  writeTurntable,
  type Framing,
  type Model,
} from './turntable';

const file = readFileSync(new URL('../../../assets/body/turntable.bin', import.meta.url));
const body = readTurntable(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);

/** What each lamp gives a point whose numbers are these. */
const lightOn = (numbers: number[], turn: number) => rowsAt(turn).map((row) => row.reduce((sum, times, i) => sum + times * numbers[i], 0));

test('a model is read back as it was written', () => {
  const small: Model = {
    points: 3,
    scale: 1.5,
    position: Int16Array.from({ length: 12 }, (_, i) => i * 100 - 500),
    normal: Int8Array.from({ length: 12 }, (_, i) => i - 6),
    waves: Array.from({ length: FOURS }, (_, four) => Int8Array.from({ length: 12 }, (_, i) => four * 10 + i)),
    most: Float32Array.from({ length: NUMBERS }, (_, i) => i / 4),
    index: Uint16Array.from([0, 1, 2]),
  };
  const again = readTurntable(writeTurntable(small));
  assert.deepEqual(again, small);
});

test('the body in the app is whole: every corner, part and number is in its place', () => {
  assert.ok(body.points > 20_000 && body.points < 65_536);
  assert.equal(body.index.length % 3, 0);
  assert.ok(body.index.every((point) => point < body.points));
  const parts = new Set(Array.from({ length: body.points }, (_, i) => body.normal[i * 4 + 3]));
  assert.deepEqual(
    [...parts].sort((a, b) => a - b),
    [0, ...bodyMuscles.map((_, i) => i + 1), PART.core, PART.disc, PART.tick],
  );
  assert.ok(body.most.every((most) => Number.isFinite(most)));
  assert.equal(body.waves.length, FOURS);
});

test('each lamp has a row of its own, and a full turn brings the light back', () => {
  const starts = LIT.map((_, i) => LIT.slice(0, i).reduce((sum, light) => sum + 1 + 2 * WAVES[light], 0));
  const means = Array.from({ length: NUMBERS }, (_, i) => (starts.includes(i) ? starts.indexOf(i) + 1 : 0));
  // The rims are one light seen from two sides.
  assert.deepEqual(lightOn(means, 1), [1, 2, 3, 3, 4]);
  const numbers = Array.from({ length: NUMBERS }, (_, i) => Math.sin(i));
  const [once, again] = [lightOn(numbers, 0.7), lightOn(numbers, 0.7 + Math.PI * 2)];
  once.forEach((light, i) => assert.ok(Math.abs(light - again[i]) < 1e-9));
});

test('a tap finds the muscle that faces you there', () => {
  const at = (turn: number, x: number, y: number) => bodyMuscles[muscleAt(body, turn + TURNED, x, y) - 1] ?? null;
  assert.equal(at(0, 112, 145), 'chest');
  assert.equal(at(0, 105, 330), 'quads');
  assert.equal(at(Math.PI, 125, 180), 'back');
  assert.equal(at(Math.PI, 118, 275), 'glutes');
  assert.equal(at(Math.PI, 112, 350), 'hamstrings');
  // The head, the disc and the room round the body are no muscle.
  assert.equal(at(0, 126, 70), null);
  assert.equal(at(0, STAGE.width / 2, 530), null);
  assert.equal(at(0, 10, 200), null);
});

test('and so it does on all of it, head to foot', () => {
  const at = (turn: number, x: number, y: number) => bodyMuscles[muscleAt(body, turn + TURNED, x, y, WHOLE) - 1] ?? null;
  assert.equal(at(0, 125, 141), 'chest');
  assert.equal(at(0, 118, 395), 'quads');
  assert.equal(at(Math.PI, 140, 165), 'back');
  assert.equal(at(Math.PI, 130, 414), 'hamstrings');
  assert.equal(at(0, 150, 45), null);
  assert.equal(at(0, 10, 200), null);
});

test('a tap just off a muscle still means it', () => {
  const across = Array.from({ length: 60 }, (_, x) => bodyMuscles[muscleAt(body, TURNED, 20 + x, 140) - 1] ?? null);
  const first = across.findIndex((muscle) => muscle !== null);
  assert.ok(first > 10);
  assert.deepEqual(new Set(across.slice(first, first + 12)), new Set(['shoulders']));
});

test('a place on the body is seen where the body has it', () => {
  // What three of Today's close-ups were taken of.
  const places = [
    { on: [0.13, 0, 1.33], facing: 0, muscles: ['chest'] },
    { on: [-0.12, 0, 1.27], facing: Math.PI, muscles: ['back'] },
    { on: [0.12, 0, 0.74], facing: 0, muscles: ['quads', 'adductors'] },
  ] as const;
  for (const view of [PROFILE, WORKOUT])
    for (const { on, facing, muscles } of places) {
      const { x, y, metre } = placeIn(view, ALL, facing + TURNED, on);
      assert.ok(muscles.some((muscle) => muscle === bodyMuscles[muscleAt(body, facing + TURNED, x, y, view) - 1]), `${muscles}`);
      assert.ok(Math.abs(metre / view.metre - 1) < 0.03, `${metre}`);
      // From further up it's further down, and twice as large twice as close.
      const closer = placeIn(view, { ...ALL, up: 0.1, closer: 2 }, facing + TURNED, on);
      assert.ok(closer.metre > metre * 1.9 && closer.y - view.middle > 2 * (y - view.middle), `${closer.y}`);
    }
});

test('the disc comes last, so it can be left out', () => {
  const end = withoutDisc(body);
  assert.equal(end % 3, 0);
  assert.ok(end > 0 && end < body.index.length);
  assert.ok(body.index.every((point, i) => body.normal[point * 4 + 3] >= PART.disc === i >= end));
  assert.equal(withoutDisc({ index: body.index.slice(0, end), normal: body.normal }), end);
});

/** How far from the middle the body reaches in Workout's view, and its top, all the way round. */
function reaches({ up, closer }: Framing) {
  const { eye, look, metre, middle, height } = WORKOUT;
  const away = awayIn(WORKOUT);
  const [ahead, down] = [(look[1] - eye[1]) / away, (look[2] - eye[2]) / away];
  const k = body.scale / 32767;
  let [side, top] = [0, Infinity];
  for (let turn = 0; turn < Math.PI * 2; turn += Math.PI / 12) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    for (let i = 0; i < body.points; i++) {
      if (body.normal[i * 4 + 3] >= PART.disc) continue;
      const [px, py] = [body.position[i * 4] * k, body.position[i * 4 + 1] * k];
      const [y, z] = [px * s + py * c - eye[1], body.position[i * 4 + 2] * k - eye[2] - up];
      const size = (metre * away * closer) / (y * ahead + z * down);
      const at = middle - (z * ahead - y * down) * size;
      top = Math.min(top, at);
      if (at > 0 && at < height) side = Math.max(side, Math.abs(px * c - py * s) * size);
    }
  }
  return { side, top };
}

test('the body fits in the view Workout sees it through, however it stands', () => {
  const bench = { name: 'Bench Press (Barbell)', muscle: 'chest' as const, sets: 3 };
  const squat = { name: 'Squat (Barbell)', muscle: 'quads' as const, sets: 3 };
  for (const exercises of [[bench], [squat], [bench, squat], []]) {
    const { framing } = standOf(exercises);
    const { side, top } = reaches(framing);
    assert.ok(side < WORKOUT.width / 2 - 4, `${side}`);
    // The whole head, unless it's seen from the hips down.
    assert.ok(framing.hips ? top < 0 : top > 50 && top < 70, `${top}`);
  }
});
