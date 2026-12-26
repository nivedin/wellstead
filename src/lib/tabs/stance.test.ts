/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { stanceOf, stancesOf, unlit } from './stance';

const bench = { name: 'Bench Press (Barbell)', muscle: 'chest' as const, sets: 3 };
const row = { name: 'Bent Over Row (Barbell)', muscle: 'back' as const, sets: 4 };
const squat = { name: 'Squat (Barbell)', muscle: 'quads' as const, sets: 4 };

describe('stanceOf', () => {
  it('turns someone to what works and lights it', () => {
    const { pose, glow } = stanceOf([bench]);
    assert.equal(pose, 'hips-front');
    assert.equal(Math.max(...glow), 1);
    assert.equal(stanceOf([row]).pose, 'hips-back');
    assert.equal(stanceOf([squat]).pose, 'stand-front');
  });

  it('leaves someone with nothing to train unlit', () => {
    assert.equal(Math.max(...unlit.glow), 0);
    assert.equal(Math.max(...stanceOf([]).glow), 0);
  });
});

describe('stancesOf', () => {
  it('gives every template one, unlike the one before it', () => {
    const work = ['a', 'b'].map((template_id) => ({ ...bench, template_id }));
    const stances = stancesOf(['a', 'b', 'c'], work);
    assert.equal(stances.get('a')?.pose, 'hips-front');
    assert.equal(stances.get('b')?.pose, 'stand-front');
    assert.deepEqual(stances.get('a')?.glow, stances.get('b')?.glow);
    assert.equal(Math.max(...stances.get('c')!.glow), 0);
  });
});
