/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, startOfDay } from '../lib/days';
import type { Profile } from '../lib/sync-protocol';
import type { WatchWorkout } from '../lib/watch-sync';
import { deleteBodyWeight, logBodyWeight } from './body-weight';
import { applyWatchHeart } from './heart';
import {
  clearHealthChanges,
  countHealthChanges,
  getHealthChanges,
  noteHeartAccess,
  startHealthWrite,
} from './health-write';
import { getSettings, updateSetting } from './settings';
import { countUnsent, fetchAll, replaceWithAccount, startAccount, sync, type Send } from './sync';
import { openTestDb } from './test-db';
import type { Db } from './types';
import { applyWatchWorkout } from './watch';
import { deleteWorkout, finishWorkout, startRest, startWorkout, updateWorkout } from './workouts';

const profile: Profile = { email: 'sam@example.com', name: 'Sam Lee', given_name: 'Sam', photo: null };
const now = Date.now();
const daysAgo = (days: number) => addDays(startOfDay(now), -days) + 3_600_000;

/** A finished workout begun at `started`. */
async function finished(db: Db, started = now - 3_600_000) {
  const id = await startWorkout(db);
  await updateWorkout(db, id, { name: 'Push', started_at: started });
  await finishWorkout(db, id);
  return id;
}

/** The ids waiting, and whether each is to be removed. Clears them, as saving does. */
async function taken(db: Db) {
  const changes = await getHealthChanges(db);
  if (!changes) return null;
  await clearHealthChanges(db, changes.last);
  const ids = (rows: { id: string; deleted_at: number | null }[]) =>
    rows.map((r) => (r.deleted_at === null ? r.id : `-${r.id}`)).sort();
  return { workouts: ids(changes.workouts), weights: ids(changes.weights) };
}

describe('saving to Health Connect', () => {
  it('waits for nothing until it’s turned on', async () => {
    const db = await openTestDb();
    await finished(db);
    await logBodyWeight(db, 72);
    assert.equal((await getSettings(db)).health_write, false);
    assert.equal(await countHealthChanges(db), 0);
    assert.equal(await getHealthChanges(db), null);
  });

  it('starts with what was logged in the 30 days before, and no more', async () => {
    const db = await openTestDb();
    const recent = await finished(db, daysAgo(29));
    await finished(db, daysAgo(31));
    const gone = await finished(db, daysAgo(2));
    await deleteWorkout(db, gone);
    const underway = await startWorkout(db);
    const weight = await logBodyWeight(db, 72, daysAgo(3));
    await logBodyWeight(db, 73, daysAgo(40));

    await startHealthWrite(db, now);
    const settings = await getSettings(db);
    assert.equal(settings.health_write, true);
    assert.equal(settings.health_write_since, addDays(startOfDay(now), -30));
    assert.deepEqual(await taken(db), { workouts: [recent], weights: [weight] });
    assert.equal(await countHealthChanges(db), 0);

    // A workout counts once it's finished, not while it's in progress.
    await startRest(db, underway, 60);
    assert.equal(await countHealthChanges(db), 0);
    await finishWorkout(db, underway);
    assert.deepEqual(await taken(db), { workouts: [underway], weights: [] });
  });

  it('takes each edit and delete made after, of what it reaches back to', async () => {
    const db = await openTestDb();
    const old = await finished(db, daysAgo(60));
    await startHealthWrite(db, now);
    assert.equal(await taken(db), null);

    const workout = await finished(db);
    const weight = await logBodyWeight(db, 72);
    assert.deepEqual(await taken(db), { workouts: [workout], weights: [weight] });

    await updateWorkout(db, workout, { name: 'Push A' });
    await logBodyWeight(db, 72.5);
    const edited = (await getHealthChanges(db))!;
    assert.deepEqual(
      edited.workouts.map((w) => w.name),
      ['Push A'],
    );
    assert.deepEqual(
      edited.weights.map((w) => [w.id, w.kg]),
      [[weight, 72.5]],
    );
    await clearHealthChanges(db, edited.last);

    await deleteWorkout(db, workout);
    await deleteBodyWeight(db, weight);
    // Logged before saving reaches back to: never written, so nothing to change.
    await updateWorkout(db, old, { name: 'Long Ago' });
    assert.deepEqual(await taken(db), { workouts: [`-${workout}`], weights: [`-${weight}`] });
    assert.equal(await countHealthChanges(db), 0);
  });

  it('keeps what changes while a save is under way for the next one', async () => {
    const db = await openTestDb();
    await startHealthWrite(db, now);
    const first = await finished(db);
    const changes = (await getHealthChanges(db))!;
    const second = await finished(db);
    await clearHealthChanges(db, changes.last);
    assert.deepEqual(await taken(db), { workouts: [second], weights: [] });
    assert.deepEqual(
      changes.workouts.map((w) => w.id),
      [first],
    );
  });

  it('stops when turned off, and on again reaches as far back as before, deletes and all', async () => {
    const db = await openTestDb();
    await startHealthWrite(db, now);
    const workout = await finished(db);
    await taken(db);

    await updateSetting(db, 'health_write', false);
    await deleteWorkout(db, workout);
    assert.equal(await countHealthChanges(db), 0);

    await startHealthWrite(db, addDays(startOfDay(now), 10));
    assert.equal((await getSettings(db)).health_write_since, addDays(startOfDay(now), -30));
    assert.deepEqual(await taken(db), { workouts: [`-${workout}`], weights: [] });
  });

  it('takes what a sync brings from another phone, and keeps its own switch to itself', async () => {
    const rows: Parameters<Send>[0]['changes'] = [];
    const send: Send = async (request) => {
      const fresh = rows.slice(request.cursor);
      rows.push(...request.changes);
      return { changes: fresh, cursor: rows.length, more: false };
    };
    const a = await openTestDb();
    await startAccount(a, profile, { sendAll: false });
    const workout = await finished(a);
    await sync(a, send);

    const b = await openTestDb();
    await startHealthWrite(b, now);
    await replaceWithAccount(b, profile, await fetchAll(send));
    assert.deepEqual(await taken(b), { workouts: [workout], weights: [] });

    // The switch and how far back it reaches are this phone's: neither is sent, though a reminder time is.
    await startHealthWrite(b, now);
    await updateSetting(b, 'health_write', false);
    assert.equal(await countUnsent(b), 0);
    await updateSetting(b, 'workout_reminder', '18:30');
    assert.equal(await countUnsent(b), 1);
    await sync(b, send);
    await sync(a, send);
    assert.equal((await getSettings(a)).workout_reminder, '18:30');
    assert.equal((await getSettings(a)).health_write, false);
  });

  it('never writes a workout an Apple Watch saved itself, nor its edits', async () => {
    const db = await openTestDb();
    await startHealthWrite(db, now);
    const doc = (id: string, over: Partial<WatchWorkout> = {}): WatchWorkout => ({
      id,
      template_id: null,
      name: 'Legs',
      started_at: now - 3_600_000,
      ended_at: now - 60_000,
      rest_ends_at: null,
      rest_seconds: null,
      updated_at: now - 60_000,
      exercises: [],
      ...over,
    });
    // Finished on the watch before the phone heard of it, and while the phone had it running.
    assert.equal(await applyWatchWorkout(db, doc('saved', { health_saved: true })), true);
    await applyWatchWorkout(db, doc('running', { ended_at: null, updated_at: now - 120_000 }));
    assert.equal(await applyWatchWorkout(db, doc('running', { health_saved: true })), true);
    // One the watch didn't save, as when Health refused it, the phone writes as ever.
    await applyWatchWorkout(db, doc('unsaved'));
    assert.deepEqual(await taken(db), { workouts: ['unsaved'], weights: [] });

    await updateWorkout(db, 'saved', { name: 'Leg Day' });
    await deleteWorkout(db, 'running');
    // Lined up by the triggers, and passed over.
    assert.deepEqual(await taken(db), { workouts: [], weights: [] });
    assert.equal(await countHealthChanges(db), 0);
  });

  it('carries each workout’s heart rate, and lines it up again when saving is turned on again', async () => {
    const db = await openTestDb();
    const started = now - 3_600_000;
    const workout = await finished(db, started);
    const plain = await finished(db, started - 7_200_000);
    const samples = Array.from({ length: 5 }, (_, i): [number, number] => [started + i * 5000, 120]);
    await applyWatchHeart(db, { workout_id: workout, samples });
    await startHealthWrite(db, now);
    const changes = (await getHealthChanges(db))!;
    const heartOf = (id: string) => changes.workouts.find((w) => w.id === id)?.heart;
    assert.deepEqual(heartOf(workout), samples);
    assert.equal(heartOf(plain), null);
    await clearHealthChanges(db, changes.last);

    // Turned off and on, as giving the heart rate permission later is, it's all lined up again.
    await updateSetting(db, 'health_write', false);
    await startHealthWrite(db, now);
    assert.deepEqual((await taken(db))?.workouts, [workout, plain].sort());
  });

  it('saves the heart rate that waited once Health Connect allows it, and only then', async () => {
    const db = await openTestDb();
    const started = now - 3_600_000;
    const workout = await finished(db, started);
    await finished(db, started - 7_200_000);
    const old = await finished(db, daysAgo(40));
    const samples = Array.from({ length: 5 }, (_, i): [number, number] => [started + i * 5000, 120]);
    await startHealthWrite(db, now);
    await noteHeartAccess(db, false);
    await applyWatchHeart(db, { workout_id: workout, samples });
    await applyWatchHeart(db, { workout_id: old, samples: samples.map(([at, bpm]) => [daysAgo(40) + at - started, bpm]) });
    // Saved without heart rate: what waited is cleared.
    await taken(db);

    await noteHeartAccess(db, false);
    assert.equal(await taken(db), null);
    // Given in Health Connect's settings: the workouts with heart rate, as far back as saving reaches.
    await noteHeartAccess(db, true);
    assert.deepEqual((await taken(db))?.workouts, [workout]);
    assert.equal((await getSettings(db)).health_heart, true);
    // Lined up once, not at every save.
    await noteHeartAccess(db, true);
    assert.equal(await taken(db), null);
    // Taken away and given again, once more.
    await noteHeartAccess(db, false);
    await noteHeartAccess(db, true);
    assert.deepEqual((await taken(db))?.workouts, [workout]);
  });
});
