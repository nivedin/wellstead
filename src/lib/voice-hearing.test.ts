/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { parseVoiceCommand, type VoiceCommand } from './voice-command';
import { HOLD, hearing } from './voice-hearing';

/** What was done and taken back, in order. */
function setUp() {
  const log: string[] = [];
  const name = (c: VoiceCommand) => (c.type === 'log' && c.set ? `log ${c.set.weight}x${c.set.reps}` : c.type);
  const { heard } = hearing(parseVoiceCommand, async (command) => {
    log.push(name(command));
    return { undo: async () => void log.push(`undo ${name(command)}`) };
  });
  return { heard, log };
}

const settle = async (ms = HOLD) => {
  mock.timers.tick(ms);
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('hearing', () => {
  it('acts on a guess that holds still, and leaves it when the final says the same', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { heard, log } = setUp();
    heard('Log 80', false);
    heard('Log 80 for 8', false);
    await settle();
    assert.deepEqual(log, ['log 80x8']);
    heard('Log 80 for 8.', true);
    await settle(0);
    assert.deepEqual(log, ['log 80x8']);
    mock.timers.reset();
  });

  it('takes the guess back when the final hears something else', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { heard, log } = setUp();
    heard('Log 80 for 8', false);
    await settle();
    heard('Log 85 for 8.', true);
    await settle(0);
    assert.deepEqual(log, ['log 80x8', 'undo log 80x8', 'log 85x8']);
    mock.timers.reset();
  });

  it('waits for the final where a guess may be the start of more', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { heard, log } = setUp();
    heard('Log', false);
    heard('Add bench', false);
    await settle();
    assert.deepEqual(log, []);
    heard('Add bench press.', true);
    await settle(0);
    assert.deepEqual(log, ['add-exercise']);
    mock.timers.reset();
  });

  it('doesn’t act on a guess still changing', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { heard, log } = setUp();
    heard('Log 80 kilos', false);
    await settle(HOLD / 2);
    heard('Log 80 kilos for 6', false);
    await settle(HOLD / 2);
    assert.deepEqual(log, []);
    await settle();
    assert.deepEqual(log, ['log 80x6']);
    mock.timers.reset();
  });
});
