/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, beforeEach, describe, it, mock } from 'node:test';

import { addClient, listClients, removeClient } from './clients';
import { createExercise, getExercise } from './exercises';
import { clientOf, ownerOf } from './owner';
import { openTestDb } from './test-db';
import type { Db } from './types';
import { getWorkoutDetail, startWorkout } from './workouts';

// The phone's files, and what's open of them.
const files = new Map<string, Db>();
const opened = new Map<string, number>();
let changes: ((event: { databaseFilePath: string; tableName: string }) => void)[] = [];
mock.module('expo-sqlite', {
  exports: {
    defaultDatabaseDirectory: '/var/SQLite',
    openDatabaseAsync: async (name: string) => {
      const db = files.get(name) ?? (await openTestDb());
      files.set(name, db);
      opened.set(name, (opened.get(name) ?? 0) + 1);
      return Object.assign(Object.create(db), {
        databasePath: `/var/SQLite/${name}`,
        closeAsync: async () => void opened.set(name, opened.get(name)! - 1),
      });
    },
    deleteDatabaseAsync: async (name: string) => {
      assert.ok(!opened.get(name), `${name} is open`);
      assert.ok(files.delete(name), `${name} isn’t there`);
    },
    addDatabaseChangeListener: (listener: (typeof changes)[number]) => {
      changes.push(listener);
      return { remove: () => (changes = changes.filter((each) => each !== listener)) };
    },
  },
});
mock.module('expo-file-system', {
  exports: {
    Directory: class {
      list = () => ['dailygoals.db', 'client-x.db-wal', ...files.keys()].map((name) => ({ name }));
    },
  },
});

let dbs: typeof import('./client-db');
before(async () => {
  dbs = await import('./client-db');
});

type Phone = Parameters<typeof dbs.openClient>[0];
let own: Phone;
beforeEach(async () => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout'] });
  files.clear();
  opened.clear();
  own = Object.assign(await openTestDb(), { databasePath: '/private/var/SQLite/dailygoals.db' }) as unknown as Phone;
});

/** What's been started and waits on no timer has run. */
const done = () => new Promise((resolve) => setImmediate(() => setImmediate(() => setImmediate(resolve))));
async function later(ms: number) {
  mock.timers.tick(ms);
  await done();
}
/** A write to a database, as SQLite tells of it. */
async function changed(file: string, tableName: string) {
  changes.forEach((each) => each({ databaseFilePath: `/private/var/SQLite/${file}`, tableName }));
  await later(30);
  // Told again, had something still been writing.
  await later(30);
}

describe('a client’s database', () => {
  it('is opened once, however many ask', async () => {
    const id = await addClient(own, 'Maya');
    assert.equal(dbs.openedClient(own, id), undefined);
    const [a, b] = await Promise.all([dbs.openClient(own, id), dbs.openClient(own, id)]);
    assert.equal(a, b);
    assert.equal(dbs.openedClient(own, id), a);
    assert.equal(opened.get(`client-${id}.db`), 1);
    assert.equal(clientOf(a), id);
  });

  it('isn’t opened for an id that’s nobody’s', async () => {
    await assert.rejects(dbs.openClient(own, 'nobody'), /No such client/);
    const id = await addClient(own, 'Maya');
    await removeClient(own, id);
    await assert.rejects(dbs.openClient(own, id), /No such client/);
    assert.equal(files.size, 0);
  });

  it('stays open while it’s used, and closes a minute after', async () => {
    const id = await addClient(own, 'Maya');
    const letGo = dbs.holdClient(id);
    const other = dbs.holdClient(id);
    const db = await dbs.openClient(own, id);
    await later(10 * 60_000);
    letGo();
    await later(10 * 60_000);
    assert.equal(dbs.openedClient(own, id), db);

    other();
    await later(50_000);
    // Used again in that minute, it starts over.
    dbs.holdClient(id)();
    await later(50_000);
    assert.equal(dbs.openedClient(own, id), db);
    await later(10_000);
    assert.equal(dbs.openedClient(own, id), undefined);
    assert.equal(opened.get(`client-${id}.db`), 0);
    // What was in it is there the next time.
    assert.ok(files.has(`client-${id}.db`));
    assert.notEqual(await dbs.openClient(own, id), db);
    assert.equal(opened.get(`client-${id}.db`), 1);
  });

  it('goes with its client, once nothing has it', async () => {
    const id = await addClient(own, 'Maya');
    const letGo = dbs.holdClient(id);
    await dbs.openClient(own, id);
    await removeClient(own, id);
    await later(10 * 60_000);
    assert.equal(files.size, 1);
    letGo();
    await later(60_000);
    assert.equal(files.size, 0);
  });

  it('is there for someone whose name is still being typed, and goes if it never is', async () => {
    await dbs.makeClient(own, 'typed');
    assert.equal(files.size, 1);
    await later(60_000);
    assert.equal(files.size, 0);

    const db = await dbs.makeClient(own, 'added');
    await addClient(own, 'Maya', 'added');
    assert.equal(await dbs.openClient(own, 'added'), db);
    await later(60_000);
    assert.equal(files.size, 1);
  });

  // Android makes the app's screen anew for a new text size, and the phone's own database is opened again with it.
  it('goes by the phone’s own as that’s opened again', async () => {
    const id = await addClient(own, 'Maya');
    const first = Object.create(own) as Phone;
    const db = await dbs.openClient(first, id);
    const closed = async () => assert.fail('It’s closed');
    Object.assign(first, { runAsync: closed, getAllAsync: closed, getFirstAsync: closed });

    assert.equal(dbs.openedClient(own, id), undefined);
    assert.equal(await dbs.openClient(own, id), db);
    assert.equal(dbs.openedClient(own, id), db);
    assert.equal(ownerOf(db), own);

    const errors = mock.method(console, 'error', () => {});
    await startWorkout(db);
    await changed(`client-${id}.db`, 'workout');
    await createExercise(own, { name: 'Garage Row', kind: 'weight_reps', equipment: 'machine', muscle: 'back' });
    await changed('dailygoals.db', 'exercise');
    assert.notEqual((await listClients(own))[0].training_since, null);
    assert.equal(errors.mock.callCount(), 0);
    errors.mock.restore();

    // It closes by that one too.
    dbs.holdClient(id)();
    await removeClient(own, id);
    await later(60_000);
    assert.equal(files.size, 0);
  });

  it('has what the trainer makes while it’s open, and tells when its client trains', async () => {
    const id = await addClient(own, 'Maya');
    const db = await dbs.openClient(own, id);
    const made = await createExercise(own, { name: 'Garage Row', kind: 'weight_reps', equipment: 'machine', muscle: 'back' });
    await changed('dailygoals.db', 'exercise');
    assert.equal((await getExercise(db, made))?.name, 'Garage Row');

    const workout = await startWorkout(db);
    await changed(`client-${id}.db`, 'workout');
    assert.equal((await listClients(own))[0].training_since, (await getWorkoutDetail(db, workout))?.started_at);
  });
});

describe('sweepClients', () => {
  it('deletes the files of those who are gone, and nobody else’s', async () => {
    const [stays, gone] = [await addClient(own, 'Maya'), await addClient(own, 'Arjun')];
    for (const id of [stays, gone, 'never']) files.set(`client-${id}.db`, await openTestDb());
    await removeClient(own, gone);
    await dbs.sweepClients(own);
    assert.deepEqual([...files.keys()], [`client-${stays}.db`]);
  });

  it('leaves one that’s being made', async () => {
    const making = dbs.makeClient(own, 'typed');
    await done();
    await dbs.sweepClients(own);
    await making;
    assert.equal(files.size, 1);
  });
});
