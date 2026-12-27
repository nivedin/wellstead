/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { exerciseLibrary } from '@/db/exercise-library';
import { equipments, trainingGoals, type Equipment } from '@/db/types';

import { experiences } from './ai-protocol';
import { exerciseClip } from './exercise-clips';
import { loaded } from './one/iron';
import { aheadOf, heftFor, liftFor, nextGear, platesFor, roundOf, weighedGear, type Gear } from './program-lifts';

const gears = equipments.filter((e): e is Gear => e !== 'other');

describe('the lifter of Build My Program', () => {
  it('has a lift for every goal with each thing, that uses it, and that can be drawn', () => {
    for (const goal of trainingGoals) {
      assert.deepEqual([...roundOf(goal, equipments)].sort(), [...gears].sort());
      for (const gear of gears) {
        const { name, from } = liftFor(goal, gear);
        const exercise = exerciseLibrary.find((e) => e.name === name);
        assert.equal(exercise?.equipment, gear, `${goal}, ${gear}: ${name}`);
        assert.ok(exerciseClip(name), name);
        // They face the goals' names, which are on the left.
        assert.ok(from[0] > 0, name);
      }
    }
  });

  it('goes through what there is, round and round, and on from what was just put away', () => {
    const on: Equipment[] = ['barbell', 'cable', 'other'];
    assert.deepEqual(roundOf('muscle', on), ['barbell', 'cable']);
    assert.equal(nextGear('muscle', on, 'barbell'), 'cable');
    assert.equal(nextGear('muscle', on, 'cable'), 'barbell');
    // Dumbbells, which are first there, are gone.
    assert.equal(nextGear('muscle', on, 'dumbbell'), 'barbell');
    assert.equal(nextGear('muscle', ['band'], 'band'), 'band');
    assert.equal(nextGear('muscle', on, null), 'barbell');
  });

  it('knows all a tap may ask for next', () => {
    const names = aheadOf('strength').map(([, { name }]) => name);
    assert.equal(names.length, gears.length + trainingGoals.length - 1);
    for (const gear of gears) assert.ok(names.includes(liftFor('strength', gear).name));
    for (const goal of trainingGoals) assert.ok(names.includes(liftFor(goal, nextGear(goal, equipments, null)).name));
  });

  it('has nothing in hand with nothing to train with, or with only what could be anything', () => {
    for (const on of [[], ['other']] as Equipment[][]) {
      assert.equal(nextGear('strength', on, 'barbell'), null);
      assert.equal(liftFor('strength', nextGear('strength', on, 'barbell')).name, 'Pull-Up');
    }
  });

  it('goes to something whose weight can be seen, when there is any', () => {
    assert.equal(weighedGear(['cable', 'dumbbell', 'barbell'], 'cable'), 'barbell');
    assert.equal(weighedGear(['cable', 'dumbbell', 'barbell'], 'dumbbell'), 'dumbbell');
    assert.equal(weighedGear(['cable', 'kettlebell'], 'cable'), 'kettlebell');
    assert.equal(weighedGear(['cable', 'band'], 'cable'), 'cable');
    assert.equal(weighedGear(['other'], null), null);
  });

  it('is heavier the longer someone has trained, with plates there are in either unit', () => {
    for (const unit of ['kg', 'lb'] as const) {
      for (const lift of [liftFor('strength', 'barbell'), liftFor('muscle', 'barbell')]) {
        const sums = experiences.map((experience) => {
          const plates = platesFor('barbell', lift, experience, unit);
          assert.equal(loaded(plates, unit).length, plates.length);
          return plates.reduce((sum, weight) => sum + weight, 0);
        });
        assert.deepEqual(
          sums,
          [...new Set(sums)].sort((a, b) => a - b),
        );
      }
    }
    const heft = experiences.map((experience) => heftFor('dumbbell', experience));
    assert.deepEqual(
      heft,
      [...heft].sort((a, b) => a - b),
    );
    assert.ok(experiences.every((experience) => heftFor('machine', experience) === 1));
    assert.deepEqual(platesFor('dumbbell', liftFor('strength', 'dumbbell'), 'advanced', 'kg'), []);
  });
});
