import { Directory } from 'expo-file-system';
import { defaultDatabaseDirectory, deleteDatabaseAsync, openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { onChange } from './changes';
import { getClient, noteTraining, shareExercises } from './clients';
import { migrate } from './migrations';
import { belongsTo } from './owner';

/** The file a client's database is in, beside the phone's own `dailygoals.db`. */
const fileOf = (id: string) => `client-${id}.db`;
const isClientFile = /^client-(.+)\.db$/;

type Open = {
  /** The phone's own it goes by. */
  own: SQLiteDatabase;
  made: Promise<SQLiteDatabase>;
  db?: SQLiteDatabase;
  stop?: () => void;
  timer?: ReturnType<typeof setTimeout>;
};

/**
 * One of each at most: two would have a queue of writes each, and break into each other's. And only of those in use, as
 * each is three open files and an iPhone lets an app have few.
 */
const open = new Map<string, Open>();
const closing = new Map<string, Promise<void>>();
/** How much on screen, or going on behind it, has each. */
const users = new Map<string, number>();
/** How long one stays open with nothing using it, in ms: the last of what was written is in by then. */
const LINGERS = 60_000;

/** A client's database, if it's open and goes by this one of the phone's own. */
export function openedClient(own: SQLiteDatabase, id: string): SQLiteDatabase | undefined {
  const its = open.get(id);
  return its?.own === own ? its.db : undefined;
}

/** Opens the database of one of the trainer's clients. An id that isn't one's, as a link from outside could have, opens nothing. */
export async function openClient(own: SQLiteDatabase, id: string): Promise<SQLiteDatabase> {
  if (!open.has(id) && !(await getClient(own, id))) throw new Error('No such client');
  return makeClient(own, id);
}

/** The same for someone who isn't a client yet: it's made while their name is typed. */
export function makeClient(own: SQLiteDatabase, id: string): Promise<SQLiteDatabase> {
  const found = open.get(id);
  if (found) {
    // The phone's own is opened again whenever Android makes the app's screen anew, as for a new text size.
    if (found.own !== own) {
      found.own = own;
      follow(id, found);
    }
    return found.made;
  }
  const its: Open = { own, made: make(own, id) };
  open.set(id, its);
  its.made.then(
    (db) => {
      its.db = db;
      follow(id, its);
      closeUnused(id);
    },
    // Another try is made the next time.
    () => open.delete(id),
  );
  return its.made;
}

async function make(own: SQLiteDatabase, id: string): Promise<SQLiteDatabase> {
  await closing.get(id);
  const db = await openDatabaseAsync(fileOf(id), { enableChangeListener: true });
  belongsTo(db, id, own);
  await migrate(db);
  await shareExercises(own, db);
  return db;
}

/** While it's open, it has what the trainer makes, and the trainer's own says what they're doing. */
function follow(id: string, its: Open) {
  const { own, db } = its;
  if (!db) return;
  its.stop?.();
  belongsTo(db, id, own);
  const share = () => void shareExercises(own, db).catch(console.error);
  const note = () => void noteTraining(own, db, id).catch(console.error);
  note();
  const stops = [
    onChange(own, (tables) => tables.has('exercise') && share()),
    onChange(db, (tables) => noted.some((table) => tables.has(table)) && note()),
  ];
  its.stop = () => stops.forEach((stop) => stop());
}

/** What `noteTraining` reads. */
const noted = ['workout', 'workout_exercise', 'workout_set'];

/** Keeps a client's database open until what it returns is called. */
export function holdClient(id: string): () => void {
  users.set(id, (users.get(id) ?? 0) + 1);
  return () => {
    users.set(id, users.get(id)! - 1);
    closeUnused(id);
  };
}

function closeUnused(id: string) {
  const its = open.get(id);
  if (!its?.db || users.get(id)) return;
  clearTimeout(its.timer);
  its.timer = setTimeout(() => {
    if (users.get(id)) return;
    open.delete(id);
    its.stop?.();
    const closed = close(its.own, id, its.db!).catch(console.error);
    closing.set(id, closed);
    closed.then(() => closing.delete(id));
  }, LINGERS);
}

/** A client who's been removed, or was never added, leaves nothing behind. */
async function close(own: SQLiteDatabase, id: string, db: SQLiteDatabase): Promise<void> {
  await db.closeAsync();
  if (!(await getClient(own, id))) await deleteDatabaseAsync(fileOf(id));
}

/** Deletes what's left of clients who are gone, where the app ended before it could. */
export async function sweepClients(own: SQLiteDatabase): Promise<void> {
  for (const { name } of new Directory(`file://${defaultDatabaseDirectory}`).list()) {
    const id = isClientFile.exec(name)?.[1];
    if (id && !(await getClient(own, id)) && !open.has(id) && !closing.has(id)) await deleteDatabaseAsync(name);
  }
}
