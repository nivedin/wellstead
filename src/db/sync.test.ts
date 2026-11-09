/// <reference types="node" />
import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { describe, it } from 'node:test';

import { clear, schema, sync as serverSync, type Sql } from '../../server/src/store';
import { PULL_LIMIT, PUSH_LIMIT, type Profile, type SyncRequest } from '../lib/sync-protocol';
import { getExercise, updateExercise } from './exercises';
import { getSettings, updateSetting } from './settings';
import {
  countUnsent,
  endAccount,
  fetchAll,
  getAccount,
  localSummary,
  replaceWithAccount,
  startAccount,
  sync,
  type Send,
} from './sync';
import { openTestDb } from './test-db';
import { listWater, logWater } from './water';
import { addExercisesToWorkout, completeSet, deleteWorkout, finishWorkout, getWorkoutDetail, startWorkout, updateSet } from './workouts';

const profile: Profile = { email: 'sam@example.com', name: 'Sam Lee', given_name: 'Sam', photo: null };

/** A user's store on the server, reached through JSON as over the network. */
function testServer() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(schema);
  const sql: Sql = {
    all: <T>(query: string, ...params: SQLInputValue[]) => raw.prepare(query).all(...params) as T[],
    run: (query, ...params) => {
      raw.prepare(query).run(...params);
    },
  };
  let reachable = true;
  const send: Send = async (request: SyncRequest) => {
    if (!reachable) throw new TypeError('Network request failed');
    raw.exec('BEGIN');
    const response = serverSync(sql, JSON.parse(JSON.stringify(request)));
    raw.exec('COMMIT');
    return JSON.parse(JSON.stringify(response));
  };
  return {
    send,
    clear: () => clear(sql),
    rowCount: (tbl: string) => sql.all<{ n: number }>('SELECT COUNT(*) AS n FROM row WHERE tbl = ?', tbl)[0].n,
    setReachable: (on: boolean) => {
      reachable = on;
    },
  };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 2));

async function workoutWithSet(db: Awaited<ReturnType<typeof openTestDb>>) {
  const id = await startWorkout(db);
  await addExercisesToWorkout(db, id, ['bench-press-barbell']);
  const detail = (await getWorkoutDetail(db, id))!;
  const set = detail.exercises[0].sets[0];
  await updateSet(db, set.id, { weight_kg: 60, reps: 8 });
  await completeSet(db, set.id);
  await finishWorkout(db, id);
  return { id, setId: set.id };
}

describe('sync', () => {
  it('brings a second phone everything the first one has', async () => {
    const server = testServer();
    const a = await openTestDb();
    const { id } = await workoutWithSet(a);
    await updateSetting(a, 'unit', 'lb');
    await updateSetting(a, 'onboarded', true);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);
    assert.equal(await countUnsent(a), 0);

    const b = await openTestDb();
    const all = await fetchAll(server.send);
    await replaceWithAccount(b, profile, all.rows, all.cursor);

    const workout = await getWorkoutDetail(b, id);
    assert.equal(workout?.exercises[0].sets[0].weight_kg, 60);
    assert.equal((await getSettings(b)).unit, 'lb');
    // Whether a phone finished onboarding is its own.
    assert.equal((await getSettings(b)).onboarded, false);
    assert.deepEqual(await localSummary(b), { workouts: 1, templates: 0, weigh_ins: 0, drinks: 0 });
    assert.equal(await countUnsent(b), 0);
  });

  it('keeps the newer edit of a row, whichever phone made it', async () => {
    const server = testServer();
    const a = await openTestDb();
    const { id, setId } = await workoutWithSet(a);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);
    const b = await openTestDb();
    const all = await fetchAll(server.send);
    await replaceWithAccount(b, profile, all.rows, all.cursor);

    await updateSet(a, setId, { reps: 10 });
    await tick();
    await updateSet(b, setId, { reps: 12 });
    await updateSetting(b, 'water_goal_ml', 3000);
    await sync(b, server.send);
    await sync(a, server.send);
    await sync(b, server.send);

    for (const phone of [a, b]) {
      assert.equal((await getWorkoutDetail(phone, id))?.exercises[0].sets[0].reps, 12);
      assert.equal((await getSettings(phone)).water_goal_ml, 3000);
      assert.equal(await countUnsent(phone), 0);
    }
  });

  it('carries deletions', async () => {
    const server = testServer();
    const a = await openTestDb();
    const { id } = await workoutWithSet(a);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);
    const b = await openTestDb();
    const all = await fetchAll(server.send);
    await replaceWithAccount(b, profile, all.rows, all.cursor);

    await tick();
    await deleteWorkout(a, id);
    await sync(a, server.send);
    await sync(b, server.send);
    assert.deepEqual(await localSummary(b), { workouts: 0, templates: 0, weigh_ins: 0, drinks: 0 });
  });

  it('keeps an edit to a library exercise when another phone joins with its own data', async () => {
    const server = testServer();
    const a = await openTestDb();
    await updateExercise(a, 'bench-press-barbell', { rest_seconds: 180 });
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);

    // A phone set up later, whose untouched copy of the library is newer than the edit.
    await tick();
    const b = await openTestDb();
    await logWater(b, 250);
    await startAccount(b, profile, { sendAll: true });
    await sync(b, server.send);
    await sync(a, server.send);

    for (const phone of [a, b]) assert.equal((await getExercise(phone, 'bench-press-barbell'))?.rest_seconds, 180);
    assert.ok(server.rowCount('exercise') < 5);
  });

  it('records nothing while signed out', async () => {
    const a = await openTestDb();
    await logWater(a, 250);
    assert.equal(await countUnsent(a), 0);
    await startAccount(a, profile, { sendAll: false });
    await logWater(a, 250);
    assert.equal(await countUnsent(a), 1);
  });

  it('keeps changes made offline until the server can be reached', async () => {
    const server = testServer();
    const a = await openTestDb();
    await startAccount(a, profile, { sendAll: false });
    server.setReachable(false);
    await logWater(a, 300);
    await assert.rejects(sync(a, server.send));
    assert.equal(await countUnsent(a), 1);
    assert.equal((await getAccount(a))?.synced_at, null);

    server.setReachable(true);
    await sync(a, server.send);
    assert.equal(await countUnsent(a), 0);
    assert.equal(server.rowCount('water'), 1);
  });

  it('sends and takes in more than one request holds', async () => {
    const server = testServer();
    const a = await openTestDb();
    await startAccount(a, profile, { sendAll: false });
    const day = new Date(2026, 10, 9, 9).getTime();
    const many = PUSH_LIMIT + PULL_LIMIT;
    for (let i = 0; i < many; i++) await logWater(a, 100, day + i);
    await sync(a, server.send);
    assert.equal(await countUnsent(a), 0);
    assert.equal(server.rowCount('water'), many);

    const b = await openTestDb();
    await startAccount(b, profile, { sendAll: false });
    await sync(b, server.send);
    assert.equal((await listWater(b, new Date(2026, 10, 9).getTime())).length, many);
  });

  it('lets a phone replace what the account had, and other phones still hear of its changes', async () => {
    const server = testServer();
    const a = await openTestDb();
    await workoutWithSet(a);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);

    server.clear();
    const b = await openTestDb();
    await logWater(b, 500);
    await startAccount(b, profile, { sendAll: true });
    await sync(b, server.send);
    assert.equal(server.rowCount('workout'), 0);

    await sync(a, server.send);
    assert.equal((await localSummary(a)).drinks, 1);
  });

  it('signing out leaves the phone as if just installed', async () => {
    const server = testServer();
    const a = await openTestDb();
    await workoutWithSet(a);
    await updateSetting(a, 'onboarded', true);
    await updateSetting(a, 'name', 'Sam');
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);

    await endAccount(a, { keepData: false });
    assert.equal(await getAccount(a), null);
    assert.deepEqual(await localSummary(a), { workouts: 0, templates: 0, weigh_ins: 0, drinks: 0 });
    const settings = await getSettings(a);
    assert.equal(settings.onboarded, false);
    assert.equal(settings.name, '');
    const exercises = await a.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM exercise');
    assert.ok(exercises!.n > 100);
  });

  it('keeps the data when the account is deleted', async () => {
    const a = await openTestDb();
    await workoutWithSet(a);
    await startAccount(a, profile, { sendAll: true });
    await endAccount(a, { keepData: true });
    assert.equal(await getAccount(a), null);
    assert.equal(await countUnsent(a), 0);
    assert.equal((await localSummary(a)).workouts, 1);
  });
});
