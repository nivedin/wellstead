/// <reference types="node" />
import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { describe, it } from 'node:test';

import { clear, parseSync, schema, sync as serverSync, type Sql } from '../../server/src/store';
import { addDays, startOfDay, startOfWeek } from '../lib/days';
import {
  BATCH_CHARS,
  PULL_LIMIT,
  PUSH_LIMIT,
  ROW_CHARS,
  SYNC_BYTES,
  type Identity,
  type Profile,
  type SyncRequest,
} from '../lib/sync-protocol';
import { getExercise, updateExercise } from './exercises';
import { applyWatchHeart } from './heart';
import { getSettings, setUnit, updateSetting } from './settings';
import { listBodyWeight, logBodyWeight } from './body-weight';
import { migrate } from './migrations';
import { logProtein, proteinOn } from './protein';
import { getSchedule, setScheduleDay } from './schedule';
import {
  countUnsent,
  dropCopies,
  endAccount,
  fetchAll,
  getAccount,
  keepOneWeek,
  localSummary,
  replaceWithAccount,
  restoreFromAccount,
  setAccountDetails,
  startAccount,
  sync,
  type Send,
} from './sync';
import { getStreak } from './streak';
import { deleteTemplate, newTemplateDraft, saveTemplate } from './templates';
import { openTestDb } from './test-db';
import { settled, transaction, writing } from './transaction';
import { listWater, logWater } from './water';
import { keepWorkoutReview } from './workout-review';
import {
  addExercisesToWorkout,
  completeSet,
  deleteWorkout,
  finishWorkout,
  getWorkoutDetail,
  startWorkout,
  updateSet,
} from './workouts';

const profile: Profile = { email: 'sam@example.com', name: 'Sam Lee', given_name: 'Sam', photo: null };

/** A user's store on the server, reached through JSON as over the network, and refusing what the server does. */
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
    const sent = JSON.stringify(request);
    if (Buffer.byteLength(sent) > SYNC_BYTES) throw new Error('Server answered 413');
    const body = parseSync(JSON.parse(sent));
    if (!body) throw new Error('Server answered 400');
    raw.exec('BEGIN');
    const response = serverSync(sql, body);
    raw.exec('COMMIT');
    return JSON.parse(JSON.stringify(response));
  };
  return {
    send,
    clear: () => clear(sql),
    data: (tbl: string, id: string) =>
      JSON.parse(sql.all<{ data: string }>('SELECT data FROM row WHERE tbl = ? AND id = ?', tbl, id)[0].data),
    rowCount: (tbl: string) => sql.all<{ n: number }>('SELECT COUNT(*) AS n FROM row WHERE tbl = ?', tbl)[0].n,
    setReachable: (on: boolean) => {
      reachable = on;
    },
  };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 2));

/** A finished workout whose notes are `notes`, written as the app would but for their length. */
async function workoutWithNotes(db: Awaited<ReturnType<typeof openTestDb>>, id: string, notes: string) {
  await db.runAsync(
    'INSERT INTO workout (id, name, notes, started_at, ended_at, created_at, updated_at) VALUES (?, ?, ?, 1, 2, 3, 4)',
    id,
    'Legs',
    notes,
  );
}

const water = (id: string, more: Record<string, unknown> = {}) => ({
  tbl: 'water',
  id,
  updated_at: 9,
  data: { id, ml: 250, logged_at: 9, created_at: 9, updated_at: 9, ...more },
});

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
    await updateSetting(a, 'voice_logging', true);
    await updateSetting(a, 'today_choice', '{"at":1,"template":null}');
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);
    assert.equal(await countUnsent(a), 0);
    // Nor is a choice made after signing in kept to send.
    await updateSetting(a, 'today_choice', '');
    await updateSetting(a, 'trainer', true);
    assert.equal(await countUnsent(a), 0);

    const b = await openTestDb();
    const all = await fetchAll(server.send);
    await replaceWithAccount(b, profile, all);

    const workout = await getWorkoutDetail(b, id);
    assert.equal(workout?.exercises[0].sets[0].weight_kg, 60);
    assert.equal((await getSettings(b)).unit, 'lb');
    // Whether a phone finished onboarding is its own, and so are its microphone, the day's choice of workout and being a
    // trainer's, as its clients are.
    assert.equal((await getSettings(b)).onboarded, false);
    assert.equal((await getSettings(b)).voice_logging, false);
    assert.equal((await getSettings(b)).today_choice, '');
    assert.equal((await getSettings(b)).trainer, false);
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
    await replaceWithAccount(b, profile, all);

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
    await replaceWithAccount(b, profile, all);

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

describe('the ways into an account', () => {
  const both: Identity[] = [
    { provider: 'apple', email: 'x9k@privaterelay.appleid.com' },
    { provider: 'google', email: 'sam@example.com' },
  ];

  it('keeps the ways in from the sign-in, and takes the server’s word for them after', async () => {
    const a = await openTestDb();
    await startAccount(a, { ...profile, identities: both.slice(0, 1) }, { sendAll: false });
    assert.deepEqual((await getAccount(a))?.identities, both.slice(0, 1));

    await a.runAsync('UPDATE account SET cursor = 7, epoch = 2, synced_at = 99');
    await setAccountDetails(a, { profile: { ...profile, name: 'Sam L', photo: 'p.png' }, identities: both });
    const account = await getAccount(a);
    assert.deepEqual(account, {
      email: profile.email,
      name: 'Sam L',
      photo: 'p.png',
      cursor: 7,
      epoch: 2,
      synced_at: 99,
      identities: both,
    });
  });

  it('starts with none listed when the sign-in didn’t say', async () => {
    const a = await openTestDb();
    await startAccount(a, profile, { sendAll: false });
    assert.deepEqual((await getAccount(a))?.identities, []);
  });

  it('keeps them when the account’s data is restored or replaced', async () => {
    const a = await openTestDb();
    await restoreFromAccount(a, { ...profile, identities: both });
    assert.deepEqual((await getAccount(a))?.identities, both);
    // As `sync` does when another phone replaced the account: with the account as this phone has it.
    await replaceWithAccount(a, (await getAccount(a))!, { rows: [], cursor: 0 });
    assert.deepEqual((await getAccount(a))?.identities, both);
  });

  it('forgets them on signing out', async () => {
    const a = await openTestDb();
    await startAccount(a, { ...profile, identities: both }, { sendAll: false });
    await endAccount(a, { keepData: true });
    await startAccount(a, profile, { sendAll: false });
    assert.deepEqual((await getAccount(a))?.identities, []);
  });

  it('reads a list it can’t make sense of as none, and leaves out what isn’t a way in', async () => {
    const a = await openTestDb();
    await startAccount(a, profile, { sendAll: false });
    await a.runAsync(`UPDATE account SET identities = 'not json'`);
    assert.deepEqual((await getAccount(a))?.identities, []);
    await a.runAsync(
      `UPDATE account SET identities = '[{"provider":"apple","email":"a@b.c"},{"provider":"facebook","email":""},7]'`,
    );
    assert.deepEqual((await getAccount(a))?.identities, [{ provider: 'apple', email: 'a@b.c' }]);
  });
});

describe('sync, when things go wrong', () => {
  it('brings a phone into line after another replaces the account, keeping what it logged since', async () => {
    const server = testServer();
    const a = await openTestDb();
    const old = await workoutWithSet(a);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);
    await tick();
    const fresh = await workoutWithSet(a);

    server.clear();
    const b = await openTestDb();
    await logWater(b, 500);
    await startAccount(b, profile, { sendAll: true });
    await sync(b, server.send);

    await sync(a, server.send);
    await sync(b, server.send);
    for (const phone of [a, b]) {
      assert.deepEqual(await localSummary(phone), { workouts: 1, templates: 0, weigh_ins: 0, drinks: 1 });
      assert.equal(await getWorkoutDetail(phone, old.id), null);
      assert.equal((await getWorkoutDetail(phone, fresh.id))?.exercises[0].sets[0].weight_kg, 60);
      assert.equal(await countUnsent(phone), 0);
    }
    assert.equal(server.rowCount('workout'), 1);
  });

  it('takes nothing in from a phone that hasn’t heard the account was replaced', async () => {
    const server = testServer();
    const epoch = (await server.send({ cursor: 0, changes: [], epoch: null })).epoch!;
    server.clear();
    const row = { tbl: 'water', id: 'w1', updated_at: 5, data: { id: 'w1', ml: 250 } };
    const refused = await server.send({ cursor: 0, changes: [row], epoch });
    assert.equal(refused.epoch, epoch + 1);
    assert.equal(server.rowCount('water'), 0);
    await server.send({ cursor: 0, changes: [row], epoch: epoch + 1 });
    assert.equal(server.rowCount('water'), 1);
  });

  it('lets a later edit win over a row stamped by a clock that ran fast', async () => {
    const server = testServer();
    const a = await openTestDb();
    const { id, setId } = await workoutWithSet(a);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);
    const b = await openTestDb();
    await replaceWithAccount(b, profile, await fetchAll(server.send));

    await a.runAsync('UPDATE workout_set SET reps = 10, updated_at = ? WHERE id = ?', Date.now() + 600_000, setId);
    await sync(a, server.send);
    await sync(b, server.send);
    await updateSet(b, setId, { reps: 12 });
    await sync(b, server.send);
    await sync(a, server.send);

    for (const phone of [a, b]) {
      assert.equal((await getWorkoutDetail(phone, id))?.exercises[0].sets[0].reps, 12);
    }
  });

  it('dates a change after the row it replaces, even when it names no time', async () => {
    const a = await openTestDb();
    const { setId } = await workoutWithSet(a);
    const at = async () =>
      (await a.getFirstAsync<{ updated_at: number }>('SELECT updated_at FROM workout_set WHERE id = ?', setId))!
        .updated_at;
    const before = await at();
    await a.runAsync('UPDATE workout_set SET reps = 3 WHERE id = ?', setId);
    assert.equal(await at(), before + 1);
  });

  it('leaves out a row it can’t store and takes the rest', async () => {
    const server = testServer();
    const a = await openTestDb();
    const { id } = await workoutWithSet(a);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);
    const detail = (await getWorkoutDetail(a, id))!;
    const set = await a.getFirstAsync<Record<string, unknown>>(
      'SELECT * FROM workout_set WHERE id = ?',
      detail.exercises[0].sets[0].id,
    );

    // A set from a newer version, with a tag this one has no name for, then a drink.
    await server.send({
      cursor: 0,
      changes: [
        { tbl: 'workout_set', id: 'newer', updated_at: 9, data: { ...set, id: 'newer', tag: 'amrap', updated_at: 9 } },
        {
          tbl: 'water',
          id: 'w1',
          updated_at: 9,
          data: { id: 'w1', ml: 250, logged_at: Date.now(), created_at: 9, updated_at: 9 },
        },
      ],
      epoch: null,
    });
    await sync(a, server.send);
    assert.equal((await localSummary(a)).drinks, 1);
    assert.equal((await getWorkoutDetail(a, id))?.exercises[0].sets.length, 1);
    await replaceWithAccount(a, profile, await fetchAll(server.send));
    assert.equal((await localSummary(a)).drinks, 1);
  });

  it('signs a phone in at once and brings the account’s data as it syncs, keeping what’s logged meanwhile', async () => {
    const server = testServer();
    const a = await openTestDb();
    const { id } = await workoutWithSet(a);
    await updateSetting(a, 'name', 'Sam');
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);

    // A phone with a workout of its own, which the account's data replaces.
    const b = await openTestDb();
    const { id: old } = await workoutWithSet(b);
    await restoreFromAccount(b, profile);
    assert.notEqual(await getAccount(b), null);
    assert.equal(await getWorkoutDetail(b, old), null);
    assert.equal(await getWorkoutDetail(b, id), null);

    await logWater(b, 250);
    await sync(b, server.send);
    assert.notEqual(await getWorkoutDetail(b, id), null);
    assert.equal((await getSettings(b)).name, 'Sam');
    assert.equal((await localSummary(b)).drinks, 1);
    assert.equal(await countUnsent(b), 0);
    assert.equal(server.rowCount('water'), 1);
    assert.equal(server.rowCount('workout'), 1);
  });

  it('leaves out a row it can’t store from among others of its table', async () => {
    const server = testServer();
    const drink = (id: string, ml: number | null) => ({
      tbl: 'water',
      id,
      updated_at: 9,
      data: { id, ml, logged_at: Date.now(), created_at: 9, updated_at: 9, deleted_at: null },
    });
    await server.send({ cursor: 0, changes: [drink('w1', 250), drink('none', null), drink('w2', 300)], epoch: null });

    const a = await openTestDb();
    await startAccount(a, profile, { sendAll: false });
    await sync(a, server.send);
    assert.equal((await localSummary(a)).drinks, 2);
    assert.equal(await countUnsent(a), 0);
  });

  it('takes a long history in a few statements, not one a row', async () => {
    const server = testServer();
    const a = await openTestDb();
    await startAccount(a, profile, { sendAll: false });
    const day = new Date(2026, 10, 9, 9).getTime();
    // More than one statement carries.
    const many = PULL_LIMIT * 6;
    await transaction(a, async () => {
      for (let i = 0; i < many; i++) await logWater(a, 100, day + i);
    });
    await sync(a, server.send);

    const b = await openTestDb();
    let statements = 0;
    const counted = {
      ...b,
      runAsync: (...args: Parameters<typeof b.runAsync>) => {
        statements++;
        return b.runAsync(...args);
      },
    } as typeof b;
    await replaceWithAccount(counted, profile, await fetchAll(server.send));
    assert.equal((await listWater(b, new Date(2026, 10, 9).getTime())).length, many);
    assert.equal(await countUnsent(b), 0);
    assert.ok(statements < many / 100, `${statements} statements for ${many} rows`);
  });

  it('starts over when the account is replaced between two pages of it', async () => {
    const server = testServer();
    const a = await openTestDb();
    await startAccount(a, profile, { sendAll: false });
    for (let i = 0; i < PULL_LIMIT + 5; i++) await logWater(a, 100);
    await sync(a, server.send);

    let pages = 0;
    const all = await fetchAll(async (request) => {
      const response = await server.send(request);
      if (++pages === 1) {
        // Another phone replaces the account with one drink of its own.
        const epoch = server.clear();
        await server.send({ cursor: 0, changes: [water('w1')], epoch });
      }
      return response;
    });
    assert.deepEqual(
      all.rows.map((row) => row.id),
      ['w1'],
    );
    assert.equal(all.epoch, 1);
  });

  it('leaves out a row that is another inside than it says outside', async () => {
    const server = testServer();
    const a = await openTestDb();
    await startAccount(a, profile, { sendAll: false });
    await updateSetting(a, 'unit', 'lb');
    await sync(a, server.send);

    const later = Date.now() + 1000;
    await server.send({
      cursor: 0,
      changes: [
        // A setting every phone shares on the outside, one this phone keeps to itself inside.
        { tbl: 'setting', id: 'unit', updated_at: later, data: { key: 'onboarded', value: 'true', updated_at: later } },
        { tbl: 'water', id: 'w1', updated_at: 9, data: { ...water('w2').data, id: '' } },
        { tbl: 'water', id: 'w3', updated_at: 9, data: { ...water('w3').data, updated_at: 5 } },
        water('w4'),
      ],
      epoch: null,
    });
    await sync(a, server.send);
    const settings = await getSettings(a);
    assert.equal(settings.onboarded, false);
    assert.equal(settings.unit, 'lb');
    assert.deepEqual(await a.getAllAsync('SELECT id FROM water'), [{ id: 'w4' }]);
    assert.equal(await countUnsent(a), 0);
  });

  it('sends in requests the server takes, however long the rows', async () => {
    const server = testServer();
    const a = await openTestDb();
    await startAccount(a, profile, { sendAll: false });
    // Three bytes a character: together more than one request may be.
    const notes = 'あ'.repeat(90_000);
    for (let i = 0; i < 20; i++) await workoutWithNotes(a, `w${i}`, notes);
    await sync(a, server.send);
    assert.equal(await countUnsent(a), 0);
    assert.equal(server.rowCount('workout'), 20);

    const b = await openTestDb();
    await startAccount(b, profile, { sendAll: false });
    await sync(b, server.send);
    assert.equal((await localSummary(b)).workouts, 20);
  });

  it('leaves out a row too long for the server, and sends the rest', async () => {
    const server = testServer();
    const a = await openTestDb();
    await startAccount(a, profile, { sendAll: false });
    await workoutWithNotes(a, 'long', 'x'.repeat(ROW_CHARS));
    await logWater(a, 250);
    await sync(a, server.send);
    assert.equal(await countUnsent(a), 0);
    assert.equal(server.rowCount('workout'), 0);
    assert.equal(server.rowCount('water'), 1);
    assert.equal((await localSummary(a)).workouts, 1);

    // Shortened, it's a change like any other.
    await a.runAsync("UPDATE workout SET notes = '', updated_at = 5 WHERE id = 'long'");
    await sync(a, server.send);
    assert.equal(server.rowCount('workout'), 1);
  });

  it('keeps no row longer than a phone would send', async () => {
    const server = testServer();
    const long = 'x'.repeat(ROW_CHARS);
    await server.send({ cursor: 0, changes: [water('w1', { note: long }), water('w2')], epoch: null });
    assert.equal(server.rowCount('water'), 1);

    // Columns of a newer version stay only while the row is within its limit with them.
    const half = 'x'.repeat(ROW_CHARS * 0.6);
    await server.send({
      cursor: 0,
      changes: [water('w2', { cup: half, updated_at: 10 })].map((r) => ({ ...r, updated_at: 10 })),
      epoch: null,
    });
    await server.send({
      cursor: 0,
      changes: [water('w2', { note: half, updated_at: 11 })].map((r) => ({ ...r, updated_at: 11 })),
      epoch: null,
    });
    assert.equal(server.data('water', 'w2').cup, undefined);
    assert.equal(server.data('water', 'w2').note, half);
  });

  it('ends a page of a pull by its size too', async () => {
    const server = testServer();
    const notes = 'x'.repeat(90_000);
    const rows = Array.from({ length: 30 }, (_, i) => water(`w${i}`, { notes }));
    for (let i = 0; i < rows.length; i += 10)
      await server.send({ cursor: 0, changes: rows.slice(i, i + 10), epoch: null });

    const first = await server.send({ cursor: 0, changes: [], epoch: null });
    assert.equal(first.more, true);
    assert.ok(JSON.stringify(first.changes).length <= BATCH_CHARS + 10_000);
    assert.equal((await fetchAll(server.send)).rows.length, 30);
  });

  it('keeps columns a phone on an older version doesn’t send', async () => {
    const server = testServer();
    await server.send({
      cursor: 0,
      changes: [{ tbl: 'water', id: 'w1', updated_at: 5, data: { id: 'w1', ml: 250, cup: 'mug' } }],
      epoch: null,
    });
    await server.send({
      cursor: 0,
      changes: [{ tbl: 'water', id: 'w1', updated_at: 6, data: { id: 'w1', ml: 300, deleted_at: null } }],
      epoch: null,
    });
    assert.deepEqual(server.data('water', 'w1'), { id: 'w1', ml: 300, cup: 'mug', deleted_at: null });
  });

  it('doesn’t double the workouts two phones both hold', async () => {
    const server = testServer();
    const a = await openTestDb();
    const b = await openTestDb();
    const at = new Date(2026, 10, 2, 18, 30).getTime();
    for (const phone of [a, b]) {
      const { id } = await workoutWithSet(phone);
      await phone.runAsync("UPDATE workout SET name = 'Push Day', started_at = ? WHERE id = ?", at, id);
    }
    await workoutWithSet(b);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);

    await dropCopies(b, (await fetchAll(server.send)).rows);
    await startAccount(b, profile, { sendAll: true });
    await sync(b, server.send);
    await sync(a, server.send);
    for (const phone of [a, b]) assert.equal((await localSummary(phone)).workouts, 2);
    assert.equal(server.rowCount('workout'), 2);
  });

  /** `phone` joins the account as Both does, and what it brings goes to `others`. */
  async function joinWithBoth(phone: Awaited<ReturnType<typeof openTestDb>>, send: Send, others: (typeof phone)[]) {
    const { rows } = await fetchAll(send);
    await dropCopies(phone, rows);
    await keepOneWeek(phone, rows);
    await startAccount(phone, profile, { sendAll: true });
    await sync(phone, send);
    for (const other of others) await sync(other, send);
  }
  /** Plans `week`, a template by weekday, as if `daysAgo`. */
  async function planned(phone: Awaited<ReturnType<typeof openTestDb>>, week: Record<number, string>, daysAgo: number) {
    for (const [day, template] of Object.entries(week)) await setScheduleDay(phone, Number(day), template);
    const at = Date.now() - daysAgo * 86_400_000;
    await phone.runAsync('UPDATE schedule SET created_at = ?', at);
  }

  it('keeps one week whole when both sides have one: the one first planned longest ago, whichever phone has it', async () => {
    const used = { 1: 'push', 3: 'pull', 5: 'legs' };
    const starter = { 1: 'upper', 2: 'lower', 4: 'upper' };
    for (const [first, second] of [
      [used, starter],
      [starter, used],
    ]) {
      const server = testServer();
      const [a, b] = [await openTestDb(), await openTestDb()];
      await planned(a, first, first === used ? 90 : 0);
      await planned(b, second, second === used ? 90 : 0);
      await startAccount(a, profile, { sendAll: true });
      await sync(a, server.send);
      await joinWithBoth(b, server.send, [a]);
      for (const phone of [a, b]) {
        assert.deepEqual(Object.fromEntries(await getSchedule(phone)), used);
        assert.equal(await countUnsent(phone), 0);
      }
    }
  });

  it('counts a plan whose templates have all been deleted as none, on either side', async () => {
    const week = { 1: 'push', 3: 'pull', 5: 'legs' };
    for (const mine of [true, false]) {
      const server = testServer();
      const [a, b] = [await openTestDb(), await openTestDb()];
      const [old, now] = mine ? [b, a] : [a, b];
      const gone = { ...newTemplateDraft(), name: 'Old' };
      await saveTemplate(old, gone);
      await planned(old, { 2: gone.id, 4: gone.id }, 90);
      await deleteTemplate(old, gone.id);
      await planned(now, week, 20);
      await startAccount(a, profile, { sendAll: true });
      await sync(a, server.send);
      await joinWithBoth(b, server.send, [a]);
      for (const phone of [a, b]) assert.deepEqual(Object.fromEntries(await getSchedule(phone)), week);
    }
  });

  it('keeps the streak of the phone whose week stays: the other was never asked of it', async () => {
    const server = testServer();
    const [a, b] = [await openTestDb(), await openTestDb()];
    const now = new Date(2026, 11, 28, 20).getTime();
    const monday = startOfWeek(startOfDay(now));
    const plan = async (phone: typeof a, name: string, days: number[], weeks: number) => {
      const draft = { ...newTemplateDraft(), name };
      await saveTemplate(phone, draft);
      for (const day of days) await setScheduleDay(phone, day, draft.id);
      await phone.runAsync('UPDATE schedule SET created_at = ?', addDays(monday, -7 * weeks));
    };
    await plan(b, 'Full Body', [1, 3, 5], 6);
    for (let week = 6; week >= 1; week--) {
      for (const day of [0, 2, 4]) {
        const { id } = await workoutWithSet(b);
        const at = addDays(monday, day - 7 * week) + 18 * 3600_000;
        await b.runAsync('UPDATE workout SET started_at = ?, ended_at = ? WHERE id = ?', at, at + 3600_000, id);
      }
    }
    await plan(a, 'Upper', [2, 4, 6], 3);
    // Changed since, so the account has days planned before as well.
    await setScheduleDay(a, 6, null);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);
    assert.equal((await getStreak(b, now)).weeks, 6);
    await joinWithBoth(b, server.send, [a]);
    for (const phone of [a, b]) assert.equal((await getStreak(phone, now)).weeks, 6);
  });

  it('takes the half of a rep off a set that comes with one, as from a phone not updated yet', async () => {
    const server = testServer();
    const [a, b] = [await openTestDb(), await openTestDb()];
    const { id } = await workoutWithSet(a);
    await a.runAsync('UPDATE workout_set SET reps = 7.5, seconds = 62.5, weight_kg = 62.5');
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);
    await restoreFromAccount(b, profile);
    await sync(b, server.send);
    const [set] = (await getWorkoutDetail(b, id))!.exercises[0].sets;
    assert.deepEqual([set.reps, set.seconds, set.weight_kg], [7, 62, 62.5]);
  });

  it('leaves the week to each day’s later change on a phone that was in the account before', async () => {
    const server = testServer();
    const [a, b] = [await openTestDb(), await openTestDb()];
    await planned(a, { 1: 'push', 3: 'pull' }, 90);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);
    await restoreFromAccount(b, profile);
    await sync(b, server.send);
    // Signed out from another phone, which leaves its data, and changed since.
    await endAccount(b, { keepData: true });
    await tick();
    await setScheduleDay(b, 3, 'rows');
    await joinWithBoth(b, server.send, [a]);
    for (const phone of [a, b]) assert.deepEqual(Object.fromEntries(await getSchedule(phone)), { 1: 'push', 3: 'rows' });
  });

  it('never puts an account’s settings back to what a new phone assumes', async () => {
    const server = testServer();
    const [a, b] = [await openTestDb(), await openTestDb()];
    await setUnit(a, 'lb');
    for (const [key, value] of [['default_rest_seconds', 180], ['step_goal', 14000], ['water_goal_ml', 4000], ['water_reminders', false]] as const) {
      await updateSetting(a, key, value);
    }
    await a.runAsync('UPDATE setting SET updated_at = 5');
    const own = await getSettings(a);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);
    await setScheduleDay(b, 1, 'upper');
    await joinWithBoth(b, server.send, [a]);
    for (const phone of [a, b]) assert.deepEqual(await getSettings(phone), own);
  });

  it('keeps a setting put back to what’s assumed and not sent yet when the app is updated', async () => {
    const server = testServer();
    const a = await openTestDb();
    await setUnit(a, 'lb');
    await updateSetting(a, 'default_rest_seconds', 180);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);
    await setUnit(a, 'kg');
    await updateSetting(a, 'default_rest_seconds', 90);
    await a.execAsync('PRAGMA user_version = 19;');
    await migrate(a);
    await sync(a, server.send);
    const { unit, default_rest_seconds } = await getSettings(a);
    assert.deepEqual([unit, default_rest_seconds], ['kg', 90]);
  });

  it('brings a phone what was logged while its version had no table for it', async () => {
    const server = testServer();
    const [a, b] = [await openTestDb(), await openTestDb()];
    await startAccount(a, profile, { sendAll: true });
    await startAccount(b, profile, { sendAll: true });
    // As 1.2.0 leaves it: read past, and not kept.
    await b.execAsync('DROP TABLE protein; PRAGMA user_version = 16;');
    await logProtein(a, 40);
    await sync(a, server.send);
    await sync(b, async (request) => {
      const response = await server.send(request);
      return { ...response, changes: response.changes.filter((row) => row.tbl !== 'protein') };
    });
    await b.execAsync('DROP TRIGGER workout_soft_delete_review; DROP TABLE workout_review; DROP TABLE health_by_watch;');
    await migrate(b);
    await sync(b, server.send);
    const today = new Date().setHours(0, 0, 0, 0);
    assert.equal(await proteinOn(b, today), 40);
  });

  it('switches the foreign key checks only for rows coming in, as that cuts short what’s being read', async () => {
    const server = testServer();
    const [a, b] = [await openTestDb(), await openTestDb()];
    await startAccount(a, profile, { sendAll: true });
    await startAccount(b, profile, { sendAll: true });
    await sync(b, server.send);
    await sync(a, server.send);
    const switched: string[] = [];
    const { execAsync } = a;
    a.execAsync = async (sql: string) => {
      if (sql.includes('foreign_keys')) switched.push(sql);
      return execAsync(sql);
    };
    await logWater(a, 250);
    await sync(a, server.send);
    assert.deepEqual(switched, []);
    assert.equal(await countUnsent(a), 0);
    await logWater(b, 330);
    await sync(b, server.send);
    await sync(a, server.send);
    assert.equal(switched.length, 2);
    assert.equal((await listWater(a, new Date().setHours(0, 0, 0, 0))).length, 2);
  });

  it('runs one transaction at a time, so none undoes another', async () => {
    const a = await openTestDb();
    const started = await Promise.allSettled([startWorkout(a), startWorkout(a)]);
    assert.deepEqual(started.map((r) => r.status).sort(), ['fulfilled', 'rejected']);

    const server = testServer();
    const id = (started.find((r) => r.status === 'fulfilled') as PromiseFulfilledResult<string>).value;
    await addExercisesToWorkout(a, id, ['bench-press-barbell']);
    const set = (await getWorkoutDetail(a, id))!.exercises[0].sets[0];
    await updateSet(a, set.id, { weight_kg: 60, reps: 8 });
    await completeSet(a, set.id);
    await startAccount(a, profile, { sendAll: true });
    // Finish lands while the sync is writing down what the server answered.
    await Promise.all([sync(a, server.send), tick().then(() => finishWorkout(a, id))]);
    await sync(a, server.send);
    assert.ok((await getWorkoutDetail(a, id))?.ended_at);
    assert.equal(await countUnsent(a), 0);
    assert.equal(server.rowCount('workout'), 1);
  });

  it('says when the writes queued are done, for the queries waiting to read', async () => {
    const a = await openTestDb();
    assert.equal(writing(), false);
    await settled();

    const order: string[] = [];
    const first = transaction(a, async () => {
      await tick();
      order.push('first');
    });
    const second = transaction(a, () => Promise.reject(new Error('no')));
    assert.equal(writing(), true);
    const done = settled().then(() => order.push('settled'));
    await first;
    assert.equal(writing(), true);
    await assert.rejects(second);
    await done;
    assert.deepEqual(order, ['first', 'settled']);
    assert.equal(writing(), false);
  });

  it('settles on one weight a day and one plan a weekday when two phones each set one', async () => {
    const server = testServer();
    const a = await openTestDb();
    await startAccount(a, profile, { sendAll: true });
    const [first, second] = [
      { ...newTemplateDraft(), name: 'Push' },
      { ...newTemplateDraft(), name: 'Pull' },
    ];
    for (const draft of [first, second]) await saveTemplate(a, draft);
    await sync(a, server.send);
    const b = await openTestDb();
    await replaceWithAccount(b, profile, await fetchAll(server.send));

    const morning = new Date(2026, 10, 9, 8).getTime();
    await logBodyWeight(a, 80.4, morning);
    await setScheduleDay(a, 1, first.id);
    await tick();
    await logBodyWeight(b, 80, morning + 3_600_000);
    await setScheduleDay(b, 1, second.id);
    await sync(a, server.send);
    await sync(b, server.send);
    await sync(a, server.send);

    for (const phone of [a, b]) {
      assert.deepEqual(
        (await listBodyWeight(phone)).map((w) => w.kg),
        [80],
      );
      assert.equal((await getSchedule(phone)).get(1), second.id);
    }
    await logBodyWeight(a, 81, morning + 7_200_000);
    assert.deepEqual(
      (await listBodyWeight(a)).map((w) => w.kg),
      [81],
    );
    assert.equal(
      (await a.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM body_weight WHERE deleted_at IS NULL'))!.n,
      1,
    );
  });
});

describe('heart rate, which stays on the phone', () => {
  /** Heart rate for workout `id`, as a watch hands it over. */
  async function withHeart(db: Awaited<ReturnType<typeof openTestDb>>, id: string) {
    const { started_at } = (await db.getFirstAsync<{ started_at: number }>('SELECT started_at FROM workout WHERE id = ?', id))!;
    const samples = Array.from({ length: 10 }, (_, i): [number, number] => [started_at + i * 5000, 120 + i]);
    assert.equal(await applyWatchHeart(db, { workout_id: id, samples }), true);
  }
  const hearts = async (db: Awaited<ReturnType<typeof openTestDb>>) =>
    (await db.getAllAsync<{ workout_id: string }>('SELECT workout_id FROM workout_heart ORDER BY workout_id')).map(
      (r) => r.workout_id,
    );

  it('keeps it through signing in with the account’s data, for the workouts the account brings back', async () => {
    const server = testServer();
    const a = await openTestDb();
    const { id } = await workoutWithSet(a);
    const { id: mine } = await workoutWithSet(a);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);
    await withHeart(a, id);
    await withHeart(a, mine);
    // Deleted from another phone while this one was signed out.
    await endAccount(a, { keepData: true });
    const b = await openTestDb();
    await replaceWithAccount(b, profile, await fetchAll(server.send));
    await deleteWorkout(b, mine);
    await startAccount(b, profile, { sendAll: true });
    await sync(b, server.send);

    // Signing in deletes every workout and the restore brings them back over the syncs after.
    await restoreFromAccount(a, profile);
    assert.deepEqual(await hearts(a), [id, mine].sort());
    await sync(a, server.send);
    assert.deepEqual(await hearts(a), [id]);
    // Nothing the account holds carries it. What keeps it from being sent is checked in heart.test.ts.
    const { rows } = await fetchAll(server.send);
    assert.ok(rows.length > 0);
    assert.ok(rows.every((row) => row.tbl !== 'workout_heart' && !('samples' in row.data)));
  });

  it('keeps it when the phone’s data is replaced with the account’s, and drops it for what the account hasn’t got', async () => {
    const server = testServer();
    const a = await openTestDb();
    const { id } = await workoutWithSet(a);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);
    const { id: unsent } = await workoutWithSet(a);
    await withHeart(a, id);
    await withHeart(a, unsent);
    await endAccount(a, { keepData: true });

    await replaceWithAccount(a, profile, await fetchAll(server.send));
    assert.deepEqual(await hearts(a), [id]);
  });

  it('goes on signing out without keeping the data', async () => {
    const a = await openTestDb();
    const { id } = await workoutWithSet(a);
    await withHeart(a, id);
    await startAccount(a, profile, { sendAll: true });
    await endAccount(a, { keepData: false });
    assert.deepEqual(await hearts(a), []);
  });

  it('stays on signing out keeping the data', async () => {
    const a = await openTestDb();
    const { id } = await workoutWithSet(a);
    await withHeart(a, id);
    await startAccount(a, profile, { sendAll: true });
    await endAccount(a, { keepData: true });
    assert.deepEqual(await hearts(a), [id]);
  });

  it('moves to the account’s copy of a workout both phones hold', async () => {
    const server = testServer();
    const a = await openTestDb();
    const b = await openTestDb();
    const at = new Date(2026, 10, 2, 18, 30).getTime();
    const ids: string[] = [];
    for (const phone of [a, b]) {
      const { id } = await workoutWithSet(phone);
      await phone.runAsync("UPDATE workout SET name = 'Push Day', started_at = ? WHERE id = ?", at, id);
      ids.push(id);
    }
    await withHeart(b, ids[1]);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);

    await dropCopies(b, (await fetchAll(server.send)).rows);
    assert.deepEqual(await hearts(b), [ids[0]]);
    await startAccount(b, profile, { sendAll: true });
    await sync(b, server.send);
    assert.deepEqual(await hearts(b), [ids[0]]);
  });
});

describe('AI Reviews on the phone', () => {
  const review = { review: { sentences: [], changes: [] }, exercises: [], from: [], saved: [], heart: true };
  const reviewed = async (db: Awaited<ReturnType<typeof openTestDb>>) =>
    (await db.getAllAsync<{ workout_id: string }>('SELECT workout_id FROM workout_review ORDER BY workout_id')).map(
      (r) => r.workout_id,
    );

  it('go with the workout when it’s taken for the account’s copy, and never to the server', async () => {
    const server = testServer();
    const [a, b] = [await openTestDb(), await openTestDb()];
    const ids: string[] = [];
    for (const db of [a, b]) {
      const { id } = await workoutWithSet(db);
      await finishWorkout(db, id);
      await db.runAsync("UPDATE workout SET name = 'Push A', started_at = 60000, ended_at = 120000 WHERE id = ?", id);
      ids.push(id);
    }
    await keepWorkoutReview(b, ids[1], review);
    await startAccount(a, profile, { sendAll: true });
    await sync(a, server.send);

    await dropCopies(b, (await fetchAll(server.send)).rows);
    assert.deepEqual(await reviewed(b), [ids[0]]);
    await startAccount(b, profile, { sendAll: true });
    await sync(b, server.send);
    assert.deepEqual(await reviewed(b), [ids[0]]);
    const { rows } = await fetchAll(server.send);
    assert.ok(rows.every((row) => (row.tbl as string) !== 'workout_review'));
  });

  it('go on signing out without keeping data, and what Claude may read is asked again either way', async () => {
    for (const keepData of [true, false]) {
      const db = await openTestDb();
      const { id } = await workoutWithSet(db);
      await finishWorkout(db, id);
      await keepWorkoutReview(db, id, review);
      await updateSetting(db, 'ai_allow', true);
      await updateSetting(db, 'ai_heart', true);
      await startAccount(db, profile, { sendAll: true });
      await endAccount(db, { keepData });
      assert.deepEqual(await reviewed(db), keepData ? [id] : []);
      const { ai_allow, ai_heart } = await getSettings(db);
      assert.deepEqual([ai_allow, ai_heart], [false, false]);
    }
  });
});
