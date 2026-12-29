import { addDays, startOfDay } from '../lib/days';

import { newId } from './id';
import { restoreRow } from './patch';
import { transaction } from './transaction';
import type { BodyWeight, Db } from './types';

const live = 'deleted_at IS NULL';

/** Records the day's weight, replacing any already logged that day. */
export async function logBodyWeight(db: Db, kg: number, at = Date.now()): Promise<string> {
  let id = '';
  await transaction(db, async () => {
    id = await writeBodyWeight(db, kg, at);
  });
  return id;
}

/** The write itself, for use inside a transaction. Anywhere else, `logBodyWeight`. */
export async function writeBodyWeight(db: Db, kg: number, at: number): Promise<string> {
  const now = Date.now();
  const day = startOfDay(at);
  // More than one only when two phones each logged the day before they synced.
  const existing = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM body_weight WHERE ${live} AND logged_at >= ? AND logged_at < ? ORDER BY logged_at DESC`,
    day,
    addDays(day, 1),
  );
  for (const extra of existing.slice(1)) {
    await db.runAsync('UPDATE body_weight SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, extra.id);
  }
  if (existing.length > 0) {
    const [{ id }] = existing;
    await db.runAsync('UPDATE body_weight SET kg = ?, logged_at = ?, updated_at = ? WHERE id = ?', kg, at, now, id);
    return id;
  }
  const id = newId();
  await db.runAsync(
    'INSERT INTO body_weight (id, kg, logged_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    id,
    kg,
    at,
    now,
    now,
  );
  return id;
}

export async function deleteBodyWeight(db: Db, id: string): Promise<void> {
  const now = Date.now();
  await db.runAsync('UPDATE body_weight SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
}

export const restoreBodyWeight = (db: Db, id: string) => restoreRow(db, 'body_weight', id);

/** Each day's weight, newest first: the last one logged that day, where two phones each logged one. */
export async function listBodyWeight(db: Db): Promise<BodyWeight[]> {
  const rows = await db.getAllAsync<BodyWeight>(`SELECT * FROM body_weight WHERE ${live} ORDER BY logged_at DESC`);
  return rows.filter((row, i) => i === 0 || startOfDay(row.logged_at) !== startOfDay(rows[i - 1].logged_at));
}
