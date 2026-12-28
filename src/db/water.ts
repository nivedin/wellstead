import { addDays } from '../lib/days';

import { newId } from './id';
import { restoreRow } from './patch';
import type { Db, Water } from './types';

const live = 'deleted_at IS NULL';

/** Logs a drink. Given an `id` it's logged once, however often it's asked for. */
export async function logWater(db: Db, ml: number, at = Date.now(), id = newId()): Promise<string> {
  const now = Date.now();
  await db.runAsync(
    'INSERT INTO water (id, ml, logged_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING',
    id,
    ml,
    at,
    now,
    now,
  );
  return id;
}

export async function deleteWater(db: Db, id: string): Promise<void> {
  const now = Date.now();
  await db.runAsync('UPDATE water SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
}

export const restoreWater = (db: Db, id: string) => restoreRow(db, 'water', id);

/** The day's drinks, latest first. */
export async function listWater(db: Db, dayStart: number): Promise<Water[]> {
  return db.getAllAsync<Water>(
    `SELECT * FROM water WHERE ${live} AND logged_at >= ? AND logged_at < ? ORDER BY logged_at DESC`,
    dayStart,
    addDays(dayStart, 1),
  );
}

/** Whether a drink has ever been logged here, deleted or not. */
export async function hasLoggedWater(db: Db): Promise<boolean> {
  return (await db.getFirstAsync('SELECT 1 FROM water LIMIT 1')) !== null;
}

/** How much the latest drink was, for the next to be: null before the first. */
export async function lastWater(db: Db): Promise<number | null> {
  const row = await db.getFirstAsync<{ ml: number }>(
    `SELECT ml FROM water WHERE ${live} ORDER BY logged_at DESC, created_at DESC LIMIT 1`,
  );
  return row?.ml ?? null;
}

/** When the latest drink was logged, or null before the first. */
export async function lastWaterAt(db: Db): Promise<number | null> {
  const row = await db.getFirstAsync<{ at: number | null }>(`SELECT MAX(logged_at) AS at FROM water WHERE ${live}`);
  return row?.at ?? null;
}

/** Total ml for each of the `days` days ending with `lastDay`, oldest first. */
export async function waterByDay(db: Db, lastDay: number, days = 7): Promise<{ day: number; ml: number }[]> {
  const first = addDays(lastDay, -(days - 1));
  const rows = await db.getAllAsync<Pick<Water, 'ml' | 'logged_at'>>(
    `SELECT ml, logged_at FROM water WHERE ${live} AND logged_at >= ? AND logged_at < ?`,
    first,
    addDays(lastDay, 1),
  );
  const totals = Array.from({ length: days }, (_, i) => ({ day: addDays(first, i), ml: 0 }));
  for (const r of rows) {
    const day = totals.findLast((t) => t.day <= r.logged_at);
    if (day) day.ml += r.ml;
  }
  return totals;
}
