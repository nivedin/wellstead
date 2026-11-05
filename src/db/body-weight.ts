import { addDays, startOfDay } from '../lib/days';

import { newId } from './id';
import type { BodyWeight, Db } from './types';

const live = 'deleted_at IS NULL';

/** Records the day's weight, replacing any already logged that day. */
export async function logBodyWeight(db: Db, kg: number, at = Date.now()): Promise<string> {
  const now = Date.now();
  const day = startOfDay(at);
  const existing = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM body_weight WHERE ${live} AND logged_at >= ? AND logged_at < ?`,
    day,
    addDays(day, 1),
  );
  if (existing) {
    await db.runAsync('UPDATE body_weight SET kg = ?, logged_at = ?, updated_at = ? WHERE id = ?', kg, at, now, existing.id);
    return existing.id;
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

/** Every weight, newest first. */
export async function listBodyWeight(db: Db): Promise<BodyWeight[]> {
  return db.getAllAsync<BodyWeight>(`SELECT * FROM body_weight WHERE ${live} ORDER BY logged_at DESC`);
}
