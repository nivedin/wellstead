/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Hero } from '../use-today';
import { shotOf } from './shot';

const chest = [{ muscle: 'chest' as const, sets: 6 }];
const lift = [{ muscle: 'chest' as const }];
const ready = (more: Partial<Hero>) => ({ state: 'ready', name: 'Push Day', worked: chest, exercises: lift, ...more }) as Hero;

describe('shotOf', () => {
  it('loads the bar for the day', () => {
    const load = (hero: Hero) => {
      const shot = shotOf(hero);
      return shot.kind === 'under' ? shot.load : shot.kind;
    };
    assert.equal(load(ready({})), 'loaded');
    assert.equal(load(ready({ state: 'back' } as Partial<Hero>)), 'light');
    assert.equal(load(ready({ state: 'first' } as Partial<Hero>)), 'bare');
    assert.equal(load(ready({ worked: [], exercises: [] })), 'bare');
  });

  it('puts the lifter down the bar once done, whole after a day for the legs', () => {
    const done = (worked: Hero['worked']) => {
      const shot = shotOf({ state: 'done', worked, exercises: lift, name: '', workoutId: '', minutes: 1, sets: 1, total: { figures: '1', word: 'kg' } });
      return shot.kind === 'done' ? shot.figure : shot.kind;
    };
    assert.equal(done(chest), 'front');
    assert.equal(done([{ muscle: 'back', sets: 4 }]), 'back');
    assert.equal(done([{ muscle: 'quads', sets: 4 }]), 'legs');
    assert.equal(done([{ muscle: 'glutes', sets: 4 }, { muscle: 'hamstrings', sets: 3 }]), 'legsback');
    assert.equal(done([]), 'front');
  });

  it('lights what still recovers on a rest day', () => {
    const shot = shotOf({ state: 'rest', worked: [{ muscle: 'quads', sets: 0.7 }], exercises: [] });
    assert.equal(shot.kind, 'rest');
    assert.equal(Math.max(...shot.glow), 1);
  });
});
