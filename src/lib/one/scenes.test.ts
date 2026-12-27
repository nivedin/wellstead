/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { exerciseLibrary } from '../../db/exercise-library';
import { clipNames, exerciseClip } from '../exercise-clips';

import { BLEED, exerciseGlow, fitStage, glowOf, isLift, lookOf } from './scenes';

describe('lookOf', () => {
  it('has pictures for a few, and draws every other exercise with a clip', () => {
    assert.equal(lookOf({ name: 'Bench Press (Barbell)', muscle: 'chest' }), 'bench');
    assert.equal(lookOf({ name: 'Bent-Over Row (Barbell)', muscle: 'back' }), 'row');
    assert.equal(lookOf({ name: 'Plank', muscle: 'abs' }), 'plank');
    const looks = exerciseLibrary.filter((e) => exerciseClip(e.name)).map((e) => lookOf(e));
    assert.equal(looks.filter((look) => look === 'drawn').length, clipNames.length - 3);
  });

  it('shows the body from the side its muscles are on for the rest, and on a phone that draws none', () => {
    assert.equal(lookOf({ name: 'Cable Crunch', muscle: 'abs' }), 'front');
    assert.equal(lookOf({ name: 'My Own', muscle: 'triceps' }), 'back');
    assert.equal(lookOf({ name: 'Leg Curl (Machine)', muscle: 'hamstrings' }), 'legsback');
    assert.equal(lookOf({ name: 'My Own', muscle: 'cardio' }), 'front');
    assert.equal(lookOf({ name: 'Lateral Raise (Dumbbell)', muscle: 'shoulders' }, false), 'front');
    assert.equal(lookOf({ name: 'Squat (Barbell)', muscle: 'quads' }, false), 'legs');
    assert.equal(lookOf({ name: 'Plank', muscle: 'abs' }, false), 'plank');
  });

  it("names exercises that are in the library, so a rename there can't lose their pictures", () => {
    const named = exerciseLibrary.map((e) => e.name);
    for (const name of ['Bench Press (Barbell)', 'Bent-Over Row (Barbell)', 'Plank']) assert.ok(named.includes(name), name);
    assert.equal(named.filter((name) => isLift(lookOf({ name, muscle: 'chest' }))).length, 2);
  });
});

describe('glow', () => {
  it('lights what leads fully and what helps a little less', () => {
    const glow = exerciseGlow({ name: 'Bench Press (Barbell)', muscle: 'chest' });
    assert.equal(glow.length, 12);
    assert.equal(glow[0], 1);
    assert.ok(glow[4] >= 0.4 && glow[4] < 1, 'triceps help');
    assert.equal(glow[7], 0, 'quads do nothing');
  });

  it("is each muscle's share of the one that did the most", () => {
    const glow = glowOf([
      { muscle: 'chest', sets: 8 },
      { muscle: 'shoulders', sets: 6 },
      { muscle: 'abs', sets: 1 },
    ]);
    assert.deepEqual([glow[0], glow[2], glow[6]].map((v) => Math.round(v * 100) / 100), [1, 0.7, 0.25]);
  });

  it('is even over the whole body, and nothing for cardio', () => {
    assert.ok(exerciseGlow({ name: 'Burpee', muscle: 'full_body' }).every((v) => v === 0.6));
    assert.ok(exerciseGlow({ name: 'Running', muscle: 'cardio' }).every((v) => v === 0));
  });
});

describe('fitStage', () => {
  it('is the drawing itself on the phone it was drawn for', () => {
    assert.deepEqual(fitStage(390, 125, 654), { k: 1, x: 0, y: 0 });
  });

  it('fills the width on a taller phone, and stays between the head and the controls on a short one', () => {
    assert.equal(fitStage(430, 137, 742).k, 430 / 390);
    const short = fitStage(375, 98, 497);
    assert.ok(short.k < 375 / 390 && short.k > 0.75);
    assert.ok(short.x > 0);
    assert.equal(short.y + 125 * short.k, 98);
  });

  it("is never so narrow on a phone that its pictures don't reach the sides", () => {
    for (const [width, top, foot] of [[320, 98, 420], [360, 102, 436], [375, 98, 497], [440, 140, 600]]) {
      const { k, x } = fitStage(width, top, foot);
      assert.ok(x <= BLEED * k, `${width}`);
    }
  });

  it('is no larger than the room there is on a broad screen', () => {
    const { k, x } = fitStage(673, 102, 661);
    assert.equal(k, (661 - 102) / (654 - 125));
    assert.ok(x > BLEED * k);
  });
});
