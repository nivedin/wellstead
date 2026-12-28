/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseSpokenSet, parseVoiceCommand, parseVoiceCommands } from './voice-command';

const set = (weight: number | null, unit: 'kg' | 'lb' | null, reps: number | null, seconds: number | null = null) => ({
  weight,
  unit,
  reps,
  seconds,
});

describe('parseSpokenSet', () => {
  it('reads weight and reps as recognition writes them', () => {
    assert.deepEqual(parseSpokenSet('Log 80 kg for 8.'), set(80, 'kg', 8));
    assert.deepEqual(parseSpokenSet('Log 80 kilos for 8 reps'), set(80, 'kg', 8));
    assert.deepEqual(parseSpokenSet('log 185 pounds for 5'), set(185, 'lb', 5));
    assert.deepEqual(parseSpokenSet('Log 80kg x 8'), set(80, 'kg', 8));
    assert.deepEqual(parseSpokenSet('Log 80 × 8'), set(80, null, 8));
    assert.deepEqual(parseSpokenSet('Log 80 for 8'), set(80, null, 8));
    assert.deepEqual(parseSpokenSet('Log 22.5 kilos for 12'), set(22.5, 'kg', 12));
  });

  it('reads numbers said as words', () => {
    assert.deepEqual(parseSpokenSet('log eighty kilos for eight'), set(80, 'kg', 8));
    assert.deepEqual(parseSpokenSet('log one twenty five for ten'), set(125, null, 10));
    assert.deepEqual(parseSpokenSet('log two oh five pounds for three'), set(205, 'lb', 3));
    assert.deepEqual(parseSpokenSet('log a hundred and five kilos for six'), set(105, 'kg', 6));
    assert.deepEqual(parseSpokenSet('log twenty two and a half kilos for twelve'), set(22.5, 'kg', 12));
    assert.deepEqual(parseSpokenSet('log sixty two point five for eight'), set(62.5, null, 8));
  });

  it('reads reps alone, seconds, and reps said first', () => {
    assert.deepEqual(parseSpokenSet('Log 12 reps'), set(null, null, 12));
    assert.deepEqual(parseSpokenSet('log forty five seconds'), set(null, null, null, 45));
    assert.deepEqual(parseSpokenSet('Log 45s'), set(null, null, null, 45));
    assert.deepEqual(parseSpokenSet('log 8 reps at 80 kilos'), set(80, 'kg', 8));
  });

  it('reads minutes', () => {
    const times: [string, number][] = [
      ['Log 1 minute', 60],
      ['Log a minute', 60],
      ['Log 2 minutes', 120],
      ['Log 1:30', 90],
      ['Log 1:45', 105],
      ['Log 1 minute 30 seconds', 90],
      ['Log 1 minute and 30 seconds', 90],
      ['Log one minute thirty', 90],
      ['Log a minute and a half', 90],
    ];
    for (const [said, seconds] of times) assert.deepEqual(parseSpokenSet(said), set(null, null, null, seconds), said);
    assert.deepEqual(parseSpokenSet('Log 60 for 45 seconds'), set(60, null, null, 45));
  });

  it('knows the weight from the reps by what’s said with them', () => {
    assert.deepEqual(parseSpokenSet('Log 5 at 100 kilos'), set(100, 'kg', 5));
    assert.deepEqual(parseSpokenSet('Log 5 100 kilos'), set(100, 'kg', 5));
    assert.deepEqual(parseSpokenSet('Log 8 at 80'), set(80, null, 8));
    assert.deepEqual(parseSpokenSet('Log 80 at 8'), set(80, null, 8));
    assert.deepEqual(parseSpokenSet('Log weight 25 reps 10'), set(25, null, 10));
    assert.deepEqual(parseSpokenSet('Log body weight for 12'), set(null, null, 12));
    assert.deepEqual(parseSpokenSet('Log zero for ten'), set(0, null, 10));
    assert.deepEqual(parseSpokenSet('Log a single at 100'), set(100, null, 1));
  });

  it('takes more reps than a number alone could be, once it says they are', () => {
    assert.deepEqual(parseSpokenSet('Log 40 reps'), set(null, null, 40));
    assert.deepEqual(parseSpokenSet('Log 20 for 40'), set(20, null, 40));
    assert.deepEqual(parseSpokenSet('Log 12.5 kilos for 45 reps'), set(12.5, 'kg', 45));
    assert.deepEqual(parseSpokenSet('Log 40'), set(40, null, null));
  });

  it('knows the reps said first from the weight after them', () => {
    assert.deepEqual(parseSpokenSet('Log 8 reps 80'), set(80, null, 8));
    assert.deepEqual(parseSpokenSet('Log 8 reps 80 kilos'), set(80, 'kg', 8));
    assert.deepEqual(parseSpokenSet('Log 20 at 12 reps'), set(20, null, 12));
    assert.deepEqual(parseSpokenSet('Log 20 at 10'), set(10, null, 20));
  });

  it('takes "single" for one rep only when no reps are said, and it isn’t of an arm', () => {
    assert.deepEqual(parseSpokenSet('Log a single at 100'), set(100, null, 1));
    assert.deepEqual(parseSpokenSet('Log a double at 100 kilos'), set(100, 'kg', 2));
    assert.deepEqual(parseSpokenSet('Log single arm row 30 for 10'), set(30, null, 10));
    assert.deepEqual(parseSpokenSet('Log single arm row 30 kilos'), set(30, 'kg', null));
  });

  it('keeps whole reps and seconds', () => {
    assert.deepEqual(parseSpokenSet('Log 80 for 8 and a half'), set(80, null, 8));
    assert.deepEqual(parseSpokenSet('Log 60 for 7.5 reps'), set(60, null, 7));
    assert.deepEqual(parseSpokenSet('Log 45.5 seconds'), set(null, null, null, 45));
  });

  it('knows a plate’s weight when it’s said, and not from how many there are', () => {
    assert.deepEqual(parseSpokenSet('Log 25 kilo plate for 12'), set(25, 'kg', 12));
    assert.equal(parseSpokenSet('Log two plates for 5'), null);
  });

  it('leaves out a weight it can’t know', () => {
    assert.equal(parseSpokenSet('Log two plates for five'), null);
  });

  it('mends what recognition gets wrong in the same way each time', () => {
    // "for" heard as a 4.
    assert.deepEqual(parseSpokenSet('Log 80 kilos 48.'), set(80, 'kg', 8));
    assert.deepEqual(parseSpokenSet('Log 60 410.'), set(60, null, 10));
    assert.deepEqual(parseSpokenSet('Log 80 kilos 4 8.'), set(80, 'kg', 8));
    assert.deepEqual(parseSpokenSet('Log 125410.'), set(125, null, 10));
    assert.deepEqual(parseSpokenSet('Log 32.548.'), set(32.5, null, 8));
    assert.deepEqual(parseSpokenSet('Log 22 1/2 kilos for 12.'), set(22.5, 'kg', 12));
    // Pounds written as money, and "Log" as "Logged".
    assert.deepEqual(parseSpokenSet('Logged £185 for 6.'), set(185, 'lb', 6));
    // A real 40-something is left alone; a weight nobody lifts is dropped.
    assert.deepEqual(parseSpokenSet('Log 45 kilos for 10'), set(45, 'kg', 10));
    assert.equal(parseSpokenSet('Log 1443.'), null);
  });

  it('takes words heard for "log" only when a set follows', () => {
    assert.deepEqual(parseSpokenSet('Lot 125 for 10.'), set(125, null, 10));
    assert.deepEqual(parseSpokenSet('Yeah, I did. Love 100 kilograms for five.'), set(100, 'kg', 5));
    assert.deepEqual(parseSpokenSet('Lot 45 seconds.'), set(null, null, null, 45));
    assert.equal(parseSpokenSet('that took a long 20 minutes'), null);
    assert.equal(parseSpokenSet('I love 2 of them'), null);
  });

  it('takes what follows the last "log", and nothing without one', () => {
    assert.deepEqual(parseSpokenSet('that was heavy. Log 100 for 3'), set(100, null, 3));
    assert.deepEqual(parseSpokenSet('Log 90 kilos for six reds. 20s for you.'), set(90, 'kg', 6));
    assert.deepEqual(parseSpokenSet('Log 80 for 8. Log 82.5 for 6. Nice.'), set(82.5, null, 6));
    assert.equal(parseSpokenSet('Yeah, I did long 64 times.'), null);
    assert.equal(parseSpokenSet('80 kilos for 8'), null);
    assert.equal(parseSpokenSet('log it'), null);
    assert.equal(parseSpokenSet('catalog 80 for 8'), null);
  });
});

describe('parseVoiceCommand', () => {
  const log = (weight: number | null, unit: 'kg' | 'lb' | null, reps: number | null, rpe: number | null = null) => ({
    type: 'log',
    set: set(weight, unit, reps),
    rpe,
  });

  it('logs a set, or the next one as it is', () => {
    assert.deepEqual(parseVoiceCommand('Log 80 kg for 8.'), log(80, 'kg', 8));
    assert.deepEqual(parseVoiceCommand('Just log.'), { type: 'log', set: null, rpe: null });
    assert.deepEqual(parseVoiceCommand('Log it'), { type: 'log', set: null, rpe: null });
    assert.deepEqual(parseVoiceCommand('Log 100 kg for 5 at RPE 8'), log(100, 'kg', 5, 8));
    assert.deepEqual(parseVoiceCommand('Log 100 for 5 RPE eight point five'), log(100, null, 5, 8.5));
    assert.deepEqual(parseVoiceCommand('Log 100 for 5 RPE eight and a half'), log(100, null, 5, 8.5));
    assert.deepEqual(parseVoiceCommand('Log 100 for 5 RPE 9'), log(100, null, 5, 9));
  });

  it('adds a set, with or without values, or an exercise', () => {
    assert.deepEqual(parseVoiceCommand('Add 90 kg'), { type: 'add-set', set: set(90, 'kg', null) });
    assert.deepEqual(parseVoiceCommand('Add 90 for 8'), { type: 'add-set', set: set(90, null, 8) });
    assert.deepEqual(parseVoiceCommand('Add a set'), { type: 'add-set', set: null });
    assert.deepEqual(parseVoiceCommand('Add one more set.'), { type: 'add-set', set: null });
    assert.deepEqual(parseVoiceCommand('Add 1 set'), { type: 'add-set', set: null });
    assert.deepEqual(parseVoiceCommand('Add one set'), { type: 'add-set', set: null });
    assert.deepEqual(parseVoiceCommand('Add bench press'), { type: 'add-exercise', name: 'bench press' });
    assert.deepEqual(parseVoiceCommand('Add the incline dumbbell press please'), {
      type: 'add-exercise',
      name: 'incline dumbbell press',
    });
    assert.equal(parseVoiceCommand('Add'), null);
  });

  it('adds several sets at once, and an exercise whatever is said after its name', () => {
    assert.deepEqual(parseVoiceCommand('Add 3 sets'), { type: 'add-set', set: null, count: 3 });
    assert.deepEqual(parseVoiceCommand('Add two more sets of 10'), { type: 'add-set', set: set(null, null, 10), count: 2 });
    assert.deepEqual(parseVoiceCommand('Add another set of 10'), { type: 'add-set', set: set(null, null, 10) });
    assert.deepEqual(parseVoiceCommand('Add bench press 80 for 8'), { type: 'add-exercise', name: 'bench press' });
    assert.deepEqual(parseVoiceCommand('Add single arm row'), { type: 'add-exercise', name: 'single arm row' });
  });

  it('changes the set checked last', () => {
    assert.deepEqual(parseVoiceCommand('Change to 7 reps'), { type: 'change', set: set(null, null, 7), rpe: null });
    assert.deepEqual(parseVoiceCommand('Make it 85 kilos'), { type: 'change', set: set(85, 'kg', null), rpe: null });
    assert.deepEqual(parseVoiceCommand('Change weight to 25'), { type: 'change', set: set(25, null, null), rpe: null });
    assert.deepEqual(parseVoiceCommand('Change reps to 35'), { type: 'change', set: set(null, null, 35), rpe: null });
    assert.deepEqual(parseVoiceCommand('RPE 9'), { type: 'change', set: null, rpe: 9 });
    assert.deepEqual(parseVoiceCommand('R P E 7'), { type: 'change', set: null, rpe: 7 });
    assert.equal(parseVoiceCommand('Make sure you drink water'), null);
  });

  it('moves on, removes a set, rests, undoes and finishes', () => {
    assert.deepEqual(parseVoiceCommand('Next exercise'), { type: 'next-exercise' });
    assert.deepEqual(parseVoiceCommand('Remove the last set'), { type: 'remove-set' });
    assert.deepEqual(parseVoiceCommand('Delete set'), { type: 'remove-set' });
    assert.deepEqual(parseVoiceCommand('Skip rest'), { type: 'skip-rest' });
    assert.deepEqual(parseVoiceCommand('Skip the timer'), { type: 'skip-rest' });
    assert.deepEqual(parseVoiceCommand('Rest 2 minutes'), { type: 'rest', seconds: 120 });
    assert.deepEqual(parseVoiceCommand('Rest for 90 seconds'), { type: 'rest', seconds: 90 });
    assert.deepEqual(parseVoiceCommand('Rest a minute and a half'), { type: 'rest', seconds: 90 });
    assert.deepEqual(parseVoiceCommand('Rest 1:30'), { type: 'rest', seconds: 90 });
    assert.deepEqual(parseVoiceCommand('Rest 1 minute 30'), { type: 'rest', seconds: 90 });
    assert.deepEqual(parseVoiceCommand('Rest one minute forty five seconds'), { type: 'rest', seconds: 105 });
    assert.deepEqual(parseVoiceCommand('Rest 3'), { type: 'rest', seconds: 180 });
    assert.deepEqual(parseVoiceCommand('Undo'), { type: 'undo' });
    assert.deepEqual(parseVoiceCommand('Undo that.'), { type: 'undo' });
    assert.deepEqual(parseVoiceCommand('Undo the last set'), { type: 'undo' });
    assert.deepEqual(parseVoiceCommand('Finish workout'), { type: 'finish' });
    assert.deepEqual(parseVoiceCommand('End the workout'), { type: 'finish' });
  });

  it('leaves talk alone', () => {
    assert.equal(parseVoiceCommand('I skip leg day sometimes'), null);
    assert.equal(parseVoiceCommand('What did you finish last night'), null);
    assert.equal(parseVoiceCommand('Next time bring a towel'), null);
    assert.equal(parseVoiceCommand('Get some rest'), null);
    assert.equal(parseVoiceCommand('We should undo the whole plan for today'), null);
  });

  it('hears every command of a phrase, in order, and one said again as a correction', () => {
    const eighty = log(80, null, 8);
    const cases: [string, unknown[]][] = [
      ['Log 80 for 8. Skip rest.', [eighty, { type: 'skip-rest' }]],
      ['Log 80 for 8, next exercise', [eighty, { type: 'next-exercise' }]],
      ['Next exercise. Log 80 for 8.', [{ type: 'next-exercise' }, eighty]],
      ['Log 80 for 8 then rest 2 minutes', [eighty, { type: 'rest', seconds: 120 }]],
      ['Log 80 for 8 log 85 for 8', [log(85, null, 8)]],
      ['Log. 80 for 8. Next exercise.', [eighty, { type: 'next-exercise' }]],
      ['Log 12 and skip rest', [log(null, null, 12), { type: 'skip-rest' }]],
      ['Log 80 for 8 and set the rest to 2 minutes', [eighty, { type: 'rest', seconds: 120 }]],
      ['that felt good, see you next week', []],
    ];
    for (const [said, commands] of cases) assert.deepEqual(parseVoiceCommands(said), commands, said);
  });

  it('reads a command recognition broke into sentences at a pause', () => {
    const tenBySix = { type: 'log', set: { weight: 10, unit: 'kg', reps: 6, seconds: null }, rpe: null };
    for (const said of ['Log. 10 kg 6.', 'Log 10 kg. 6.', 'Log 10. Kg 6.', 'Log 10kg6', 'Log 10 KG6']) {
      assert.deepEqual(parseVoiceCommand(said), tenBySix, said);
    }
    assert.deepEqual(parseVoiceCommand('Log 10 kg 6. Log'), { type: 'log', set: null, rpe: null });
  });

  it('skips the rest on "Skip" alone', () => {
    for (const said of ['Skip', 'Skip.', 'Skip, skip', 'Skip rest']) {
      assert.deepEqual(parseVoiceCommand(said), { type: 'skip-rest' }, said);
    }
  });

  it('hears the commands as recognition writes them', () => {
    const cases: [string, unknown][] = [
      ['Add asset', { type: 'add-set', set: null }],
      ['At a set', { type: 'add-set', set: null }],
      ['Had a set.', { type: 'add-set', set: null }],
      ['Add 1 more set', { type: 'add-set', set: null }],
      ['Next', { type: 'next-exercise' }],
      ['Next one', { type: 'next-exercise' }],
      ['Next exercises', { type: 'next-exercise' }],
      ['Undue', { type: 'undo' }],
      ['RP 9', { type: 'change', set: null, rpe: 9 }],
      ['Just lock', { type: 'log', set: null, rpe: null }],
      ['Log 50 kilo 6x', { type: 'log', set: { weight: 50, unit: 'kg', reps: 6, seconds: null }, rpe: null }],
    ];
    for (const [said, command] of cases) assert.deepEqual(parseVoiceCommand(said), command, said);
    // Still an exercise, and still talk.
    assert.deepEqual(parseVoiceCommand('Add bench press'), { type: 'add-exercise', name: 'bench press' });
    assert.equal(parseVoiceCommand('Next set is the heavy one'), null);
  });
});
