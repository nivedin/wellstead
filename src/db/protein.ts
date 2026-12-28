import { addDays, startOfDay } from '../lib/days';

import { newId } from './id';
import { getSettings } from './settings';
import type { Db, Protein } from './types';

const live = 'deleted_at IS NULL';

/**
 * Logs so many grams. `remainder` is for what was left of a day's goal, which isn't an amount to go on with. Given an
 * `id` it's logged once, however often it's asked for.
 */
export async function logProtein(db: Db, grams: number, at = Date.now(), remainder = false, id = newId()): Promise<string> {
  const now = Date.now();
  await db.runAsync(
    'INSERT INTO protein (id, grams, remainder, logged_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING',
    id,
    grams,
    remainder ? 1 : 0,
    at,
    now,
    now,
  );
  return id;
}

export async function deleteProtein(db: Db, id: string): Promise<void> {
  const now = Date.now();
  await db.runAsync('UPDATE protein SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
}

/** The day's entries, latest first. */
export async function listProtein(db: Db, dayStart: number): Promise<Protein[]> {
  return db.getAllAsync<Protein>(
    `SELECT * FROM protein WHERE ${live} AND logged_at >= ? AND logged_at < ? ORDER BY logged_at DESC`,
    dayStart,
    addDays(dayStart, 1),
  );
}

/** What the last entry was, for the next to be: null before the first. */
export async function lastProtein(db: Db): Promise<number | null> {
  const row = await db.getFirstAsync<{ grams: number }>(
    `SELECT grams FROM protein WHERE ${live} AND remainder = 0 ORDER BY logged_at DESC, created_at DESC LIMIT 1`,
  );
  return row?.grams ?? null;
}

/** Logs what's left of a day's goal, as had just now, or late on a day that's gone. Null when there's nothing left. */
export async function reachProtein(db: Db, dayStart: number, now = Date.now()): Promise<string | null> {
  const { protein_goal: goal } = await getSettings(db);
  const left = goal - (await proteinOn(db, dayStart));
  return left > 0 ? logProtein(db, left, onDay(dayStart, now), true) : null;
}

/** Now, or the last minute of a day that's gone. */
export const onDay = (dayStart: number, now = Date.now()) => Math.min(now, addDays(dayStart, 1) - 60_000);

/** The day's grams. */
export async function proteinOn(db: Db, dayStart: number): Promise<number> {
  return (await listProtein(db, dayStart)).reduce((sum, entry) => sum + entry.grams, 0);
}

/** Total grams for each of the `days` days ending with `lastDay`, oldest first. */
export async function proteinByDay(db: Db, lastDay: number, days = 7): Promise<{ day: number; grams: number }[]> {
  const first = addDays(lastDay, -(days - 1));
  const rows = await db.getAllAsync<Pick<Protein, 'grams' | 'logged_at'>>(
    `SELECT grams, logged_at FROM protein WHERE ${live} AND logged_at >= ? AND logged_at < ?`,
    first,
    addDays(lastDay, 1),
  );
  const totals = Array.from({ length: days }, (_, i) => ({ day: addDays(first, i), grams: 0 }));
  for (const row of rows) {
    const day = totals.find((t) => t.day === startOfDay(row.logged_at));
    if (day) day.grams += row.grams;
  }
  return totals;
}
