/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { exerciseLibrary } from '@/db/exercise-library';
import { exerciseClip } from '@/lib/exercise-clips';
import { STAGE } from '@/lib/one/camera';
import { loaded } from '@/lib/one/iron';
import { shots } from '@/lib/one/shots';
import { isOlympic } from '@/lib/plates';

import { LIGHTS, PLACES } from './shaders';
import { LABELS, shootOf } from './shoot';

const taken = exerciseLibrary.filter((e) => exerciseClip(e.name)).map((e) => ({ name: e.name, shoot: shootOf(e)! }));

describe('shootOf', () => {
  it('takes every exercise with a clip, and no other', () => {
    assert.ok(taken.length > 60);
    assert.equal(shootOf({ name: 'Running', muscle: 'cardio' }), null);
  });

  it('says something only about clips there are', () => {
    const ids = new Set(taken.map(({ name }) => exerciseClip(name)!.id));
    for (const id of Object.keys(shots)) assert.ok(ids.has(id), id);
  });

  it('fits what one pass can hold, with as much on the bar as it takes', () => {
    for (const { name, shoot } of taken) {
      if (shoot.barbell) shoot.load(loaded([25, 25, 20, 15, 10, 5, 2.5, 1.25], 'kg'), 'kg');
      shoot.pose(shoot.rest);
      const places = new Set(shoot.things.map((thing) => thing.place));
      assert.ok(places.size <= PLACES, `${name}: ${places.size} places`);
      assert.ok(shoot.lights.night.length <= LIGHTS, name);
      // By day two more are the sky.
      assert.ok(shoot.lights.day.length + 2 <= LIGHTS, name);
      for (const { label } of shoot.things) assert.ok(!label || LABELS.includes(label), `${name}: ${label}`);
    }
  });

  it('has a bar to load for each exercise whose plates are told, and no other', () => {
    for (const { name, shoot } of taken) {
      const { equipment } = exerciseLibrary.find((e) => e.name === name)!;
      assert.equal(shoot.barbell !== null, isOlympic({ name, equipment }), name);
    }
  });

  it('is on whole pixels of the stage, the lifter clear of its top', () => {
    for (const { name, shoot } of taken)
      for (const { top, foot } of Object.values(shoot.rows)) {
        assert.ok(top >= 0 && foot <= STAGE.height && foot > top, `${name}: ${top} to ${foot}`);
        assert.equal(top % 4, 0, name);
        assert.equal(foot % 4, 0, name);
      }
  });

  it('has the bar on the stage, from left to right', () => {
    const lifts = taken.filter(({ shoot }) => shoot.barbell);
    assert.ok(lifts.length > 15);
    for (const { name, shoot } of lifts) {
      const { left, middle, right } = shoot.barbell!.ends;
      assert.ok(left.x < middle.x && middle.x < right.x, name);
      assert.ok(middle.x > 60 && middle.x < 330 && middle.y > 200 && middle.y < 620, `${name}: ${middle.x}, ${middle.y}`);
    }
  });

  it('goes the longer way for its rep, and leaves nothing without a place on the way', () => {
    for (const { name, shoot } of taken) {
      assert.ok(Math.abs(shoot.away - shoot.rest) >= 0.5, name);
      for (const p of [0, 0.5, 1]) {
        shoot.pose(p);
        for (const m of [...shoot.bones, ...shoot.things.map((thing) => thing.place)]) assert.ok(m.elements.every(Number.isFinite), `${name} at ${p}`);
      }
    }
  });
});
