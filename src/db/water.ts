import { newId } from './id';
import type { Db, Water } from './types';

const live = 'deleted_at IS NULL';

/** Local midnight on the day of `at`. */
export function startOfDay(at: number): number {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Local midnight `days` days after `dayStart`; safe across daylight-saving changes. */
export function addDays(dayStart: number, days: number): number {
  const d = new Date(dayStart);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}

export async function logWater(db: Db, ml: number, at = Date.now()): Promise<string> {
  const id = newId();
  const now = Date.now();
  await db.runAsync(
    'INSERT INTO water (id, ml, logged_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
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

/** The day's drinks, latest first. */
export async function listWater(db: Db, dayStart: number): Promise<Water[]> {
  return db.getAllAsync<Water>(
    `SELECT * FROM water WHERE ${live} AND logged_at >= ? AND logged_at < ? ORDER BY logged_at DESC`,
    dayStart,
    addDays(dayStart, 1),
  );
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
