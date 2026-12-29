/// <reference types="node" />
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { cardPlan, LAST, type CardPlan, type CardTap } from '@/lib/workout-card';

import { applyCardTap } from './card';
import { openTestDb } from './test-db';
import type { Db } from './types';
import {
  addExercisesToWorkout,
  addSet,
  completeSet,
  createSuperset,
  endRest,
  finishWorkout,
  getPreviousSets,
  getRest,
  getWorkoutDetail,
  startRest,
  startWorkout,
  updateSet,
  updateWorkoutExercise,
} from './workouts';

const START = Date.UTC(2026, 11, 27, 17, 0, 0);

async function read(db: Db, id: string) {
  const workout = await getWorkoutDetail(db, id);
  assert.ok(workout);
  return workout;
}

async function planOf(db: Db, id: string, more: Partial<Parameters<typeof cardPlan>[0]> = {}): Promise<CardPlan> {
  const workout = await read(db, id);
  const previous = new Map(
    await Promise.all(
      workout.exercises.map(async (e) => [e.exercise_id, await getPreviousSets(db, e.exercise_id, id)] as const),
    ),
  );
  return cardPlan({
    workout,
    previous,
    focus: null,
    running: null,
    unit: 'kg',
    defaultRest: 90,
    accent: 'burgundy',
    quietRest: null,
    restAlerts: true,
    picture: () => ({ name: '', from: 0 }),
    ...more,
  });
}

/** Two sets of bench at 80 × 5, a minute's plank, and push-ups nothing's known of. */
async function sample() {
  const db = await openTestDb();
  const id = await startWorkout(db);
  await addExercisesToWorkout(db, id, ['bench-press-barbell', 'plank', 'push-up']);
  const { exercises } = await read(db, id);
  await addSet(db, exercises[0].id);
  const [bench, plank] = (await read(db, id)).exercises;
  for (const set of bench.sets) await updateSet(db, set.id, { weight_kg: 80, reps: 5 });
  await updateSet(db, plank.sets[0].id, { seconds: 60 });
  await updateWorkoutExercise(db, plank.id, { rest_seconds: 45 });
  // Planned: its sets are as old as the workout.
  await db.runAsync('UPDATE workout SET created_at = created_at + 1000 WHERE id = ?', id);
  const workout = await read(db, id);
  return { db, id, workout, sets: workout.exercises.map((e) => e.sets.map((s) => s.id)) };
}

const tap = (workout: string, set: string, kind: CardTap['kind'], more: Partial<CardTap> = {}): CardTap => ({
  id: 'tap',
  workout,
  set,
  kind,
  at: START,
  ...more,
});

describe('cardPlan', () => {
  it('lists the sets to come as the app words them, and what comes after the last', async () => {
    const { db, id, sets } = await sample();
    const plan = await planOf(db, id);
    assert.deepEqual([plan.done, plan.of, plan.rest, plan.heldFrom], [0, 4, null, null]);
    assert.deepEqual(
      plan.sets.map(({ id, lift, load, brief, place, action, does, hold, rest, fresh }) => [id, lift, load, brief, place, action, does, hold, rest, fresh]),
      [
        [sets[0][0], 'Bench Press', '80 kg × 5', '80 × 5', 'Set 1 of 2', 'Log Set 1 of 2', 'log', 0, 90, false],
        [sets[0][1], 'Bench Press', '80 kg × 5', '80 × 5', 'Set 2 of 2', 'Log Set 2 of 2', 'log', 0, 90, false],
        [sets[1][0], 'Plank', '1:00', '1:00', 'Set 1 of 1', 'Start', 'hold', 60, 45, true],
        [sets[2][0], 'Push-Up', '', '', 'Set 1 of 1', 'Enter Reps', 'open', 0, 0, true],
        [LAST, 'All Sets Done', '800 kg', 'Done', '', 'Finish Workout', 'open', 0, 0, true],
      ],
    );
  });

  it('rests after the last set too when it was added by hand, as another may follow', async () => {
    const { db, id } = await sample();
    await db.runAsync('UPDATE workout SET created_at = created_at - 5000 WHERE id = ?', id);
    assert.deepEqual((await planOf(db, id)).sets.map((s) => s.rest), [90, 90, 45, 90, 0]);
  });

  it('says only the reps of a set whose weight isn’t known', async () => {
    const { db, id, sets } = await sample();
    await updateSet(db, sets[0][1], { weight_kg: null });
    const plan = await planOf(db, id);
    assert.deepEqual(plan.sets.slice(0, 2).map(({ load, brief }) => [load, brief]), [['80 kg × 5', '80 × 5'], ['5 reps', '5 reps']]);
  });

  it('is written as the file both phones test against', async () => {
    const { db, id } = await sample();
    const plan = await planOf(db, id);
    const ids = new Map<string, string>();
    const text = JSON.stringify({ ...plan, startedAt: START, name: 'Push Day' }, null, 2).replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,
      (id) => ids.get(id) ?? ids.set(id, ids.size === 0 ? 'workout' : `set-${ids.size}`).get(id)!,
    );
    const file = 'fixtures/workout-card/plan.json';
    if (!existsSync(file) || readFileSync(file, 'utf8') !== `${text}\n`) {
      mkdirSync('fixtures/workout-card', { recursive: true });
      writeFileSync(file, `${text}\n`);
    }
  });

  it('has the rest under way, and whose it is to tell', async () => {
    const { db, id, sets } = await sample();
    await completeSet(db, sets[0][0]);
    const ends = await startRest(db, id, 90);
    const plan = await planOf(db, id);
    assert.deepEqual(plan.rest, { from: ends - 90_000, to: ends, quiet: false });
    assert.equal(plan.sets[0].id, sets[0][1]);
    assert.equal(plan.sets[0].fresh, false);
    assert.equal((await planOf(db, id, { quietRest: ends })).rest?.quiet, true);
    // Turned off, none is told, whoever begins it.
    assert.deepEqual([plan.quiet, (await planOf(db, id, { restAlerts: false })).quiet], [false, true]);
  });

  it('says what comes straight after in a superset, as the app does, and rests after the round', async () => {
    const { db, id, workout, sets } = await sample();
    await createSuperset(db, [workout.exercises[0].id, workout.exercises[1].id]);
    const plan = await planOf(db, id);
    assert.deepEqual(plan.sets.slice(0, 3).map((s) => [s.id, s.action, s.rest, s.fresh]), [
      [sets[0][0], 'Log, Then Plank', 0, false],
      [sets[1][0], 'Start', 45, true],
      // Its partner has no set left to rest after.
      [sets[0][1], 'Log, Then Push-Up', 0, true],
    ]);
  });

  it('puts the timed set that is running first, whichever it is, until it is done', async () => {
    const { db, id, sets } = await sample();
    const running = { setId: sets[1][0], startedAt: START };
    const plan = await planOf(db, id, { running });
    assert.equal(plan.heldFrom, START);
    assert.deepEqual(plan.sets.map((s) => s.id), [sets[1][0], sets[0][0], sets[0][1], sets[2][0], LAST]);
    await completeSet(db, sets[1][0]);
    assert.equal((await planOf(db, id, { running })).heldFrom, null);
  });

  it('keeps a long name short, for the time beside it', async () => {
    const { db, id } = await sample();
    const workout = { ...(await read(db, id)), name: 'Upper Body Strength and Arms' };
    assert.equal((await planOf(db, id, { workout })).name, 'Upper Body Strength…');
  });

  it('asks for exercises in an empty workout', async () => {
    const db = await openTestDb();
    const plan = await planOf(db, await startWorkout(db));
    assert.deepEqual(plan.sets.map(({ id, lift, action, does }) => [id, lift, action, does]), [
      [LAST, 'No Exercises Yet', 'Add Exercises', 'open'],
    ]);
    assert.equal(plan.of, 0);
  });

  it("fills a set from last time's", async () => {
    const { db, id, sets } = await sample();
    for (const set of sets[0]) await completeSet(db, set);
    await finishWorkout(db, id);
    const next = await startWorkout(db);
    await addExercisesToWorkout(db, next, ['bench-press-barbell']);
    assert.equal((await planOf(db, next)).sets[0].load, '80 kg × 5');
  });
});

describe('applyCardTap', () => {
  it('logs the set as of the tap, with its rest', async () => {
    const { db, id, sets } = await sample();
    const at = Date.now() - 20_000;
    await applyCardTap(db, tap(id, sets[0][0], 'log', { at, to: at + 90_000 }));
    const [set] = (await read(db, id)).exercises[0].sets;
    assert.deepEqual([set.completed_at, set.weight_kg, set.reps], [at, 80, 5]);
    assert.deepEqual(await getRest(db, id), { ends_at: at + 90_000, seconds: 90 });
  });

  it('changes nothing the second time, nor for a set done since or a workout finished', async () => {
    const { db, id, sets } = await sample();
    const at = Date.now() - 20_000;
    await applyCardTap(db, tap(id, sets[0][0], 'log', { at, to: at + 90_000 }));
    await endRest(db, id);
    await applyCardTap(db, tap(id, sets[0][0], 'log', { at: at + 1, to: at + 90_001 }));
    assert.equal((await getRest(db, id)).ends_at, null);
    assert.equal((await read(db, id)).exercises[0].sets[0].completed_at, at);
    await finishWorkout(db, id);
    await applyCardTap(db, tap(id, sets[0][1], 'log', { at }));
    assert.equal((await read(db, id)).exercises[0].sets.length, 1);
  });

  it('starts the count of a timed set only while it is still to do', async () => {
    const { db, id, sets } = await sample();
    assert.equal(await applyCardTap(db, tap(id, sets[1][0], 'hold')), true);
    await applyCardTap(db, tap(id, sets[1][0], 'stop', { seconds: 72 }));
    assert.equal(await applyCardTap(db, tap(id, sets[1][0], 'hold')), false);
  });

  it('logs what a timed set was held for', async () => {
    const { db, id, sets } = await sample();
    await applyCardTap(db, tap(id, sets[1][0], 'stop', { seconds: 72 }));
    const [set] = (await read(db, id)).exercises[1].sets;
    assert.deepEqual([set.seconds, set.completed_at], [72, START]);
  });

  it('moves the end of a rest, keeping its start, once however often it is told', async () => {
    const { db, id, sets } = await sample();
    const ends = await startRest(db, id, 90);
    for (let i = 0; i < 2; i++) await applyCardTap(db, tap(id, sets[0][0], 'more', { to: ends + 15_000 }));
    assert.deepEqual(await getRest(db, id), { ends_at: ends + 15_000, seconds: 105 });
    // One already over isn't brought back.
    await endRest(db, id);
    await applyCardTap(db, tap(id, sets[0][0], 'more', { to: Date.now() - 1 }));
    assert.equal((await getRest(db, id)).ends_at, null);
  });

  it('skips the rest it was tapped in, not one begun since', async () => {
    const { db, id, sets } = await sample();
    await startRest(db, id, 90);
    await applyCardTap(db, tap(id, sets[0][0], 'skip', { at: Date.now() - 60_000 }));
    assert.notEqual((await getRest(db, id)).ends_at, null);
    await applyCardTap(db, tap(id, sets[0][0], 'skip', { at: Date.now() + 1 }));
    assert.equal((await getRest(db, id)).ends_at, null);
  });
});
