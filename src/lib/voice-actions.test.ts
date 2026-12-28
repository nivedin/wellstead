/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, describe, it, mock } from 'node:test';

import { openTestDb } from '@/db/test-db';
import type { SetValues } from '@/db/types';

// The hold being counted: its set, and how long it's been held.
let held: { setId: string; seconds: number } | null = null;
mock.module('./stopwatch', {
  exports: {
    stopStopwatch: (setId: string) => {
      const seconds = held?.setId === setId ? held.seconds : null;
      if (seconds !== null) held = null;
      return seconds;
    },
  },
});

let voice: typeof import('./voice-actions');
let parse: typeof import('./voice-command').parseVoiceCommand;
let workouts: typeof import('@/db/workouts');
let drafts: typeof import('./one/drafts');
let settingsOf: typeof import('@/db/settings').getSettings;
before(async () => {
  voice = await import('./voice-actions');
  parse = (await import('./voice-command')).parseVoiceCommand;
  workouts = await import('@/db/workouts');
  drafts = await import('./one/drafts');
  settingsOf = (await import('@/db/settings')).getSettings;
});

async function benchAndRow(planned = false) {
  const db = await openTestDb();
  const id = await workouts.startWorkout(db);
  await workouts.addExercisesToWorkout(db, id, ['bench-press-barbell', 'bent-over-row-barbell']);
  // A plan's sets are written with their workout, and ones added by hand after it began.
  await db.runAsync(`UPDATE workout SET created_at = created_at ${planned ? '+' : '-'} 1000 WHERE id = ?`, id);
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

  it('logs with what’s typed on the page, but for what’s said in its place', async () => {
    const { db, say, read, sets } = await benchAndRow();
    await workouts.addSet(db, (await read()).exercises[0].id);
    const own = (await read()).exercises[0].sets;
    const before = { weight_kg: 80, reps: 8, seconds: null };
    for (const set of own) await workouts.updateSet(db, set.id, before);
    /** What the page does with a change to a set while its keys are up. */
    const typed = (setId: string, change: Partial<SetValues>) =>
      drafts.holdDraft(setId, async (said = {}) => {
        drafts.dropDraft(setId);
        const patch = Object.fromEntries(Object.entries(change).filter(([field]) => !(field in said)));
        await workouts.changeSet(db, setId, patch, before, true);
      });
    typed(own[0].id, { weight_kg: 8 });
    const logged = await say('Log 82.5 for 6');
    assert.deepEqual(await sets(0), ['82.5x6✓', '80x8']);
    await logged!.undo();
    assert.deepEqual(await sets(0), ['80x8', '80x8']);
    typed(own[0].id, { weight_kg: 100 });
    assert.equal((await say('Just log'))?.label, '100 kg × 8');
    // It's carried down, as Log on the page does.
    assert.deepEqual(await sets(0), ['100x8✓', '100x8']);
  });

  it('adds as many sets as are said', async () => {
    const { say, sets } = await benchAndRow();
    await say('Log 80 for 8');
    const added = await say('Add 2 more sets');
    assert.equal(added?.label, 'Added 2 Sets');
    assert.deepEqual(await sets(0), ['80x8✓', '80x8', '80x8']);
    await added!.undo();
    assert.deepEqual(await sets(0), ['80x8✓']);
  });

  it('takes what’s being typed in the set it changes, but for what’s said in its place', async () => {
    const { db, say, read, sets } = await benchAndRow();
    await say('Log 80 for 8');
    const own = (await read()).exercises[0].sets[0];
    drafts.holdDraft(own.id, async (said = {}) => {
      drafts.dropDraft(own.id);
      const patch = Object.fromEntries(Object.entries({ weight_kg: 8, reps: 6 }).filter(([field]) => !(field in said)));
      await workouts.changeSet(db, own.id, patch, own);
    });
    const changed = await say('Make it 85');
    assert.deepEqual(await sets(0), ['85x6✓']);
    // Its keys closing after that writes nothing over it.
    await drafts.saveDrafts();
    assert.deepEqual(await sets(0), ['85x6✓']);
    await changed!.undo();
    assert.deepEqual(await sets(0), ['80x6✓']);
  });

  it('ends a hold being counted when it’s logged, at the time it was held unless one is said', async () => {
    const db = await openTestDb();
    const id = await workouts.startWorkout(db);
    await workouts.addExercisesToWorkout(db, id, ['plank']);
    const settings = await settingsOf(db);
    const say = (text: string) => voice.runVoiceCommand(db, id, parse(text) as never, { settings });
    const set = async (at: number) => (await workouts.getWorkoutDetail(db, id))!.exercises[0].sets[at];
    held = { setId: (await set(0)).id, seconds: 52 };
    assert.equal((await say('Log it'))?.label, '0:52');
    assert.equal((await set(0)).seconds, 52);
    assert.equal(held, null);
    await say('Add a set');
    held = { setId: (await set(1)).id, seconds: 7 };
    await say('Log 45 seconds');
    assert.equal((await set(1)).seconds, 45);
    // Another set's count goes on.
    await say('Add a set');
    held = { setId: 'another', seconds: 9 };
    await say('Log 30 seconds');
    assert.deepEqual(held, { setId: 'another', seconds: 9 });
    held = null;
  });

  it('rests after every set of a workout built as it goes, its last so far as well', async () => {
    const { say, read } = await benchAndRow();
    for (const said of ['Log 80 for 8', 'Log 80 for 8', 'Next exercise', 'Log 60 for 10', 'Log 60 for 10']) {
      await say(said);
      assert.ok((await read()).rest_ends_at != null, said);
    }
  });

  it('starts no rest after a planned workout’s last set, and ends the one before it', async () => {
    const { say, read } = await benchAndRow(true);
    await say('Log 80 for 8');
    assert.ok((await read()).rest_ends_at != null);
    await say('Next exercise');
    const last = await say('Log 60 for 10');
    assert.equal((await read()).rest_ends_at, null);
    await last!.undo();
    assert.ok((await read()).rest_ends_at != null);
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
    assert.equal(spokenSet({ weight_kg: null, reps: 1, seconds: null }, 'bodyweight_reps', 'kg', null), '1 rep');
    assert.equal(spokenSet({ weight_kg: -20, reps: 8, seconds: null }, 'bodyweight_reps', 'kg', null), 'minus 20 by 8');
    assert.equal(spokenSet({ weight_kg: null, reps: null, seconds: 45 }, 'duration', 'kg', null), '45 seconds');
    assert.equal(spokenTime(120), '2 minutes');
    assert.equal(spokenTime(90), '1 minute 30');
  });
});
