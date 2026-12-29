/// <reference types="node" />
import assert from 'node:assert/strict';
import { it, mock } from 'node:test';

/** Who hears of the app coming and going. */
const hears = new Set<(state: string) => void>();
mock.module('react-native', {
  exports: {
    AppState: {
      addEventListener: (_: string, hear: (state: string) => void) => {
        hears.add(hear);
        return { remove: () => hears.delete(hear) };
      },
    },
  },
});
const goes = (state: string) => hears.forEach((hear) => hear(state));

it('draws again as they come back, and once it has settled, however fast they come and go', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { onReturn } = await import('./in-front');
  let drawn = 0;
  const done = onReturn(() => drawn++);
  goes('background');
  t.mock.timers.tick(2000);
  assert.equal(drawn, 0);
  goes('active');
  assert.equal(drawn, 1);
  t.mock.timers.tick(100);
  goes('background');
  t.mock.timers.tick(2000);
  // Gone again before it settled: nothing's drawn for an app that's away.
  assert.equal(drawn, 1);
  goes('active');
  t.mock.timers.tick(2000);
  assert.equal(drawn, 3);
  goes('active');
  done();
  t.mock.timers.tick(2000);
  assert.equal(drawn, 4);
  assert.equal(hears.size, 0);
});
