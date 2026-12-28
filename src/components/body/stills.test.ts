/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, beforeEach, describe, it, mock } from 'node:test';

/**
 * expo-gl as it is on iOS (`EXGLContext.mm`): what's drawn waits for a flush, which does nothing from the app leaving
 * the front till it's back; and a picture is of whatever is there, flushed or not.
 */
let state = 'active';
let shown = 'nothing';
let waiting: (() => void)[] = [];
let whileTaken: (() => void) | null = null;
const listeners = new Set<(state: string) => void>();
const flush = () => {
  if (state === 'active') waiting.splice(0).forEach((draw) => draw());
};
const turn = (to: string) => {
  state = to;
  flush();
  listeners.forEach((heard) => heard(to));
};
mock.module('react-native', {
  exports: {
    AppState: {
      get currentState() {
        return state;
      },
      addEventListener: (_: string, heard: (state: string) => void) => {
        listeners.add(heard);
        return { remove: () => listeners.delete(heard) };
      },
    },
  },
});
mock.module('expo-gl', {
  exports: {
    GLView: {
      createContextAsync: async () => ({}),
      takeSnapshotAsync: async () => {
        whileTaken?.();
        whileTaken = null;
        flush();
        return { uri: shown };
      },
    },
  },
});
mock.module('expo-file-system', { exports: { Paths: { cache: '' }, Directory: class {} } });

let stillsOf: typeof import('./stills').stillsOf;
before(async () => {
  ({ stillsOf } = await import('./stills'));
});
beforeEach(() => {
  state = 'active';
  waiting = [];
});

const settled = () => new Promise((done) => setTimeout(done, 5));
const open = () =>
  stillsOf(async () => (day: string, dark: boolean) => {
    waiting.push(() => (shown = `${dark ? 'dark' : 'light'} ${day}`));
    return {} as WebGLFramebuffer;
  });
const week = ['Mon', 'Tue', 'Wed'];

describe('a list of drawn pictures', () => {
  it('is each its own when the app leaves the front meanwhile, as to turn the phone light in Control Centre', async () => {
    const still = open();
    assert.deepEqual(await Promise.all(week.map((day) => still(day, true))), ['dark Mon', 'dark Tue', 'dark Wed']);
    turn('inactive');
    const light = Promise.all(week.map((day) => still(day, false)));
    await settled();
    turn('active');
    assert.deepEqual(await light, ['light Mon', 'light Tue', 'light Wed']);
    assert.equal(listeners.size, 0);
  });

  it('takes one again that the app left the front during', async () => {
    const still = open();
    await still('Mon', true);
    whileTaken = () => turn('inactive');
    const next = still('Tue', true);
    await settled();
    turn('active');
    assert.equal(await next, 'dark Tue');
  });
});
