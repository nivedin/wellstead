/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, describe, it, mock } from 'node:test';

import { openTestDb } from '@/db/test-db';

// The rest alert is a phone notification.
const alerts: (number | null)[] = [];
mock.module('./rest-alert', {
  exports: {
    scheduleRestAlert: async (endsAt: number) => void alerts.push(endsAt),
    cancelRestAlert: async () => void alerts.push(null),
  },
});

let voice: typeof import('./voice-actions');
let parse: typeof import('./voice-command').parseVoiceCommand;
let workouts: typeof import('@/db/workouts');
let settingsOf: typeof import('@/db/settings').getSettings;
before(async () => {
  voice = await import('./voice-actions');
  parse = (await import('./voice-command')).parseVoiceCommand;
  workouts = await import('@/db/workouts');
  settingsOf = (await import('@/db/settings')).getSettings;
});

async function benchAndRow() {
  const db = await openTestDb();
  const id = await workouts.startWorkout(db);
  await workouts.addExercisesToWorkout(db, id, ['bench-press-barbell', 'bent-over-row-barbell']);
  const settings = await settingsOf(db);
  const say = async (text: string) => {
    const command = parse(text);
    assert.ok(command && command.type !== 'undo' && command.type !== 'finish', text);
    return voice.runVoiceCommand(db, id, command, { settings });
  };
  const read = async () => (await workouts.getWorkoutDetail(db, id))!;
  const sets = async (at: number) =>
    (await read()).exercises[at].sets.map((s) => `${s.weight_kg ?? '-'}x${s.reps ?? '-'}${s.completed_at != null ? '✓' : ''}`);
  return { db, id, say, read, sets };
}

describe('runVoiceCommand', () => {
  it('stays on the exercise and adds a set when its sets are done; undo takes the set away too', async () => {
    const { say, sets } = await benchAndRow();
    assert.equal((await say('Log 80 kg for 8'))?.label, '80 kg × 8');
    assert.deepEqual(await sets(0), ['80x8✓']);
    const second = await say('Log 82.5 kg for 6');
    assert.deepEqual(await sets(0), ['80x8✓', '82.5x6✓']);
    assert.deepEqual(await sets(1), ['-x-']);
    await second!.undo();
    assert.deepEqual(await sets(0), ['80x8✓']);
  });

  it('adds a set without checking it, then "Just log" checks it', async () => {
    const { say, sets } = await benchAndRow();
    await say('Log 80 for 8');
    assert.equal((await say('Add 90 kg'))?.label, 'Added 90 kg × 8');
    assert.deepEqual(await sets(0), ['80x8✓', '90x8']);
    await say('Just log');
    assert.deepEqual(await sets(0), ['80x8✓', '90x8✓']);
  });

  it('moves to the next exercise when told, and changes or removes sets', async () => {
    const { say, sets } = await benchAndRow();
    await say('Log 80 for 8');
    assert.equal((await say('Next exercise'))?.label, 'Bent-Over Row (Barbell)');
    await say('Log 60 for 10');
    assert.deepEqual(await sets(1), ['60x10✓']);
    assert.equal((await say('Change to 9 reps'))?.label, '60 kg × 9');
    assert.deepEqual(await sets(1), ['60x9✓']);
    assert.equal((await say('RPE 8'))?.label, 'RPE 8');
    await say('Add a set');
    assert.deepEqual(await sets(1), ['60x9✓', '60x9']);
    const removed = await say('Remove set');
    assert.deepEqual(await sets(1), ['60x9✓']);
    await removed!.undo();
    assert.deepEqual(await sets(1), ['60x9✓', '60x9']);
  });

  it('adds an exercise by name and works on it next', async () => {
    const { say, read } = await benchAndRow();
    const added = await say('Add dumbbell curls');
    assert.match(added!.label, /^Added .*Curl.*Dumbbell/);
    await say('Log 12 kg for 10');
    const curl = (await read()).exercises[2];
    assert.equal(curl.sets[0].weight_kg, 12);
    await added!.undo();
    assert.equal((await read()).exercises.length, 2);
    assert.equal(await say('Add the quantum flux'), null);
  });

  it('starts, skips and puts back the rest', async () => {
    const { say, read } = await benchAndRow();
    await say('Log 80 for 8');
    assert.ok((await read()).rest_ends_at != null);
    const skipped = await say('Skip rest');
    assert.equal((await read()).rest_ends_at, null);
    await skipped!.undo();
    assert.ok((await read()).rest_ends_at != null);
    assert.equal((await say('Rest 2 minutes'))?.label, 'Rest 2:00');
    assert.equal((await read()).rest_seconds, 120);
  });
});

describe('spokenSet', () => {
  it('says a set short, with a unit only when one other than the exercise’s was said', () => {
    const { spokenSet, spokenTime } = voice;
    assert.equal(spokenSet({ weight_kg: 85, reps: 8, seconds: null }, 'weight_reps', 'kg', null), '85 by 8');
    assert.equal(spokenSet({ weight_kg: 83.91458845, reps: 5, seconds: null }, 'weight_reps', 'kg', 'lb'), '185 pounds by 5');
    assert.equal(spokenSet({ weight_kg: null, reps: 12, seconds: null }, 'bodyweight_reps', 'kg', null), '12 reps');
    assert.equal(spokenSet({ weight_kg: -20, reps: 8, seconds: null }, 'bodyweight_reps', 'kg', null), 'minus 20 by 8');
    assert.equal(spokenSet({ weight_kg: null, reps: null, seconds: 45 }, 'duration', 'kg', null), '45 seconds');
    assert.equal(spokenTime(120), '2 minutes');
    assert.equal(spokenTime(90), '1 minute 30');
  });
});
