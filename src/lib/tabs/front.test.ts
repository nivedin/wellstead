/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { frontOf, type Front } from './front';

const ids = ['push', 'pull', 'legs', null];
const monday = { of: 'all monday', ids, planned: 'pull' };
const choose = (front: Front, at: number): Front => ({ ...front, at, own: true, making: false });
const named = ({ ids: all, at }: Front) => all[at];

describe('frontOf', () => {
  it("begins with today's, or the first where today's isn't among them", () => {
    assert.equal(named(frontOf(null, monday)), 'pull');
    assert.equal(named(frontOf(null, { ...monday, planned: null })), 'push');
    assert.equal(named(frontOf(null, { ...monday, planned: 'arms' })), 'push');
    assert.equal(named(frontOf(null, { ...monday, ids: [null], planned: null })), null);
  });

  it('is the very same while nothing changes', () => {
    const front = frontOf(null, monday);
    assert.equal(frontOf(front, { ...monday, ids: [...ids] }), front);
  });

  it("follows today's until one's chosen, then keeps that one", () => {
    const front = frontOf(null, monday);
    assert.equal(named(frontOf(front, { ...monday, planned: 'legs' })), 'legs');
    const chosen = choose(front, 0);
    assert.equal(named(frontOf(chosen, { ...monday, planned: 'legs' })), 'push');
    assert.equal(named(frontOf(chosen, { ...monday, ids: ['legs', 'pull', 'push', null] })), 'push');
  });

  it("goes back to today's in another folder, on another day, and once a workout's done", () => {
    const chosen = choose(frontOf(null, monday), 2);
    assert.equal(named(frontOf(chosen, { ...monday, of: 'all tuesday' })), 'pull');
    assert.equal(named(frontOf(chosen, { of: 'travel monday', ids: ['hotel', null], planned: 'pull' })), 'hotel');
  });

  it('has one that was just made in front', () => {
    const last = choose(frontOf(null, monday), 3);
    assert.equal(named(frontOf(last, { ...monday, ids: ['push', 'pull', 'legs', 'arms', null] })), 'arms');
    // From the menu, with another in front.
    const making = { ...frontOf(null, monday), making: true };
    assert.equal(named(frontOf(making, { ...monday, ids: ['push', 'pull', 'legs', 'arms', null] })), 'arms');
    assert.equal(named(frontOf(frontOf(null, { ...monday, ids: [null], planned: null }), { ...monday, ids: ['a', null], planned: 'a' })), 'a');
    // One from another phone doesn't push in, and nor does a whole program.
    assert.equal(named(frontOf(choose(making, 0), { ...monday, ids: ['push', 'pull', 'legs', 'arms', null] })), 'push');
    assert.equal(named(frontOf(making, { ...monday, ids: ['push', 'pull', 'legs', 'a', 'b', null] })), 'pull');
  });

  it("has whoever's next to one that's gone", () => {
    const chosen = choose(frontOf(null, monday), 2);
    assert.equal(named(frontOf(chosen, { ...monday, ids: ['push', 'pull', null] })), null);
    assert.equal(named(frontOf(choose(chosen, 0), { ...monday, ids: ['pull', 'legs', null] })), 'pull');
    // It wasn't chosen, so today's takes over again.
    assert.equal(named(frontOf(frontOf(choose(chosen, 0), { ...monday, ids: ['pull', 'legs', null] }), { ...monday, planned: 'legs', ids: ['pull', 'legs', null] })), 'legs');
  });
});
