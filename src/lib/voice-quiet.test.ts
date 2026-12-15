/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { QUIET_FOR, quietDetector } from './voice-quiet';

/** Levels every 20 ms: `[level, ms]` pairs, run in turn. */
function feed(steps: [number, number][]) {
  const said: string[] = [];
  const level = quietDetector(10, { speech: () => said.push('speech'), quiet: (at) => said.push(`quiet ${at}`) });
  let at = 0;
  for (const [db, ms] of steps) {
    for (const end = at + ms; at < end; at += 20) level(db, at);
  }
  return said;
}

describe('quietDetector', () => {
  it('hears speech over the room, and its end once quiet for a moment', () => {
    assert.deepEqual(feed([[-60, 1000], [-30, 600], [-60, QUIET_FOR + 40]]), ['speech', 'quiet 1580']);
  });

  it('keeps a phrase whole across the gaps between words', () => {
    assert.deepEqual(feed([[-60, 500], [-30, 200], [-60, 100], [-30, 200], [-60, 400]]), ['speech', 'quiet 980']);
  });

  it('hears speech over loud music, and not the music', () => {
    assert.deepEqual(feed([[-35, 3000], [-20, 400], [-35, 400]]), ['speech', 'quiet 3380']);
  });
});
