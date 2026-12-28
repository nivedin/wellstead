/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { parseVoiceCommands, type VoiceCommand } from './voice-command';
import { HOLD, hearing, SETTLE } from './voice-hearing';

/** What was done and taken back, in order. */
function setUp() {
  const log: string[] = [];
  const name = (c: VoiceCommand) => (c.type === 'log' && c.set ? `log ${c.set.weight}x${c.set.reps}` : c.type);
  const { heard, speech, quiet } = hearing(parseVoiceCommands, async (command) => {
    log.push(name(command));
    return { undo: async () => void log.push(`undo ${name(command)}`) };
  });
  return { heard, speech, quiet, log };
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
    assert.deepEqual(log, []);
    await settle(SETTLE);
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

  it('reads a command finalised in pieces as one', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { heard, log } = setUp();
    heard('Log', false);
    heard('Log.', true);
    heard('10 kg', false);
    await settle();
    assert.deepEqual(log, []);
    heard('10 kg 6', false);
    await settle();
    assert.deepEqual(log, ['log 10x6']);
    heard('10 kg 6.', true);
    await settle(SETTLE);
    assert.deepEqual(log, ['log 10x6']);
    // The next is a command of its own.
    heard('Log 12 for 5.', true);
    await settle(0);
    assert.deepEqual(log, ['log 10x6', 'log 12x5']);
    mock.timers.reset();
  });

  it('doesn’t act on half a number, nor take a guess back while more is coming', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { heard, log } = setUp();
    heard('Log 1', false);
    await settle();
    assert.deepEqual(log, []);
    heard('Log 10 kg 6', false);
    await settle();
    heard('Log 10 kg.', true);
    await settle(SETTLE / 2);
    heard('6', false);
    heard('6.', true);
    await settle(SETTLE);
    assert.deepEqual(log, ['log 10x6']);
    mock.timers.reset();
  });

  it('logs "Just log" and skips at once, and a bare "Log" once nothing follows', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { heard, log } = setUp();
    heard('Just log', false);
    await settle(0);
    assert.deepEqual(log, ['log']);
    heard('Just log.', true);
    await settle(0);
    heard('Skip', false);
    await settle(0);
    assert.deepEqual(log, ['log', 'skip-rest']);
    heard('Skip.', true);
    heard('Log.', true);
    await settle(0);
    assert.deepEqual(log, ['log', 'skip-rest']);
    await settle(SETTLE);
    assert.deepEqual(log, ['log', 'skip-rest', 'log']);
    mock.timers.reset();
  });

  it('keeps holding when a guess is only written differently', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { heard, log } = setUp();
    heard('log 80 for 8', false);
    await settle(HOLD - 50);
    heard('Log 80 for 8.', false);
    await settle(50);
    assert.deepEqual(log, ['log 80x8']);
    mock.timers.reset();
  });

  it('goes as soon as the microphone is quiet, and at once for a guess heard after', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { heard, speech, quiet, log } = setUp();
    speech();
    heard('Log 80 for 8', false);
    quiet();
    await settle(0);
    assert.deepEqual(log, ['log 80x8']);
    heard('Log 80 for 8.', true);
    speech();
    heard('Log 90', false);
    quiet();
    heard('Log 90 for 5', false);
    await settle(0);
    assert.deepEqual(log, ['log 80x8', 'log 90x5']);
    mock.timers.reset();
  });

  it('does every command said in one breath, and takes back only what turns out to be something else', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { heard, log } = setUp();
    heard('Log 80 for 8', false);
    await settle();
    assert.deepEqual(log, ['log 80x8']);
    heard('Log 80 for 8 next', false);
    await settle(0);
    heard('Log 80 for 8. Next exercise.', true);
    await settle(0);
    assert.deepEqual(log, ['log 80x8', 'next-exercise']);

    // Heard whole at once, both are done.
    heard('Log 60 for 10. Skip rest.', true);
    await settle(0);
    assert.deepEqual(log.slice(2), ['log 60x10', 'skip-rest']);

    // The end was talk: only that is taken back.
    heard('Log 70 for 5 next', false);
    await settle(0);
    heard('Log 70 for 5. Next time I’ll go up.', true);
    await settle(0);
    assert.deepEqual(log.slice(4), ['log 70x5', 'next-exercise', 'undo next-exercise']);

    // The start was: all of it is, last first.
    heard('Log 50 for 5 next', false);
    await settle(0);
    heard('Log 60 for 5. Next.', true);
    await settle(0);
    assert.deepEqual(log.slice(7), [
      'log 50x5',
      'next-exercise',
      'undo next-exercise',
      'undo log 50x5',
      'log 60x5',
      'next-exercise',
    ]);
    mock.timers.reset();
  });

  it('keeps a set when only the first piece of it is finalised, however late the rest', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { heard, log } = setUp();
    heard('Log 80 for 8', false);
    await settle();
    heard('Log 80.', true);
    await settle(SETTLE * 2);
    assert.deepEqual(log, ['log 80x8']);
    heard('for 8.', true);
    await settle(SETTLE);
    assert.deepEqual(log, ['log 80x8']);

    heard('Log 85 for 5', false);
    await settle();
    heard('Log 85.', true);
    heard('for 5.', true);
    await settle(SETTLE);
    assert.deepEqual(log, ['log 80x8', 'log 85x5']);
    mock.timers.reset();
  });
});
