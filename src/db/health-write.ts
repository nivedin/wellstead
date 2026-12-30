import { addDays, startOfDay } from '../lib/days';
import type { HealthWeight, HealthWorkout } from '../lib/health-records';

import { readSamples } from './heart';
import { getSettings, writeSetting } from './settings';
import { exclusive, transaction } from './transaction';
import type { Db } from './types';

/** How far back saving reaches when it's turned on. */
const DAYS_BEFORE = 30;

/**
 * Turns saving to Health Connect on for this phone, and lines up what was logged in the 30 days
 * before. From here the triggers on `workout` and `body_weight` line up each finished workout and
 * weight as it's written, by this phone or by a sync.
 */
export async function startHealthWrite(db: Db, now = Date.now()): Promise<void> {
  const from = addDays(startOfDay(now), -DAYS_BEFORE);
  await transaction(db, async () => {
    const before = (await getSettings(db)).health_write_since;
    // On before: what was saved then still follows its edits and deletes, however far back.
    await writeSetting(db, 'health_write_since', before > 0 ? Math.min(before, from) : from);
    await writeSetting(db, 'health_write', true);
    // And what was deleted while it was off may be there to take away. The first time, nothing is.
    const which = before > 0 ? '' : 'AND deleted_at IS NULL';
    await db.runAsync(
      `INSERT INTO health_change (tbl, row_id)
       SELECT 'workout', id FROM workout WHERE ended_at IS NOT NULL AND started_at >= ? ${which}`,
      from,
    );
    await db.runAsync(
      `INSERT INTO health_change (tbl, row_id) SELECT 'body_weight', id FROM body_weight WHERE logged_at >= ? ${which}`,
      from,
    );
  });
}

/**
 * Keeps up with Health Connect's heart rate permission, which can be given or taken away there at any
 * time. The first save after it's given lines up the heart rate that waited without it, as far back
 * as saving reaches.
 */
export async function noteHeartAccess(db: Db, granted: boolean): Promise<void> {
  await transaction(db, async () => {
    const { health_heart, health_write_since } = await getSettings(db);
    if (granted === health_heart) return;
    await writeSetting(db, 'health_heart', granted);
    if (!granted) return;
    await db.runAsync(
      `INSERT INTO health_change (tbl, row_id)
       SELECT 'workout', h.workout_id FROM workout_heart h JOIN workout w ON w.id = h.workout_id
       WHERE w.ended_at IS NOT NULL AND w.started_at >= ?`,
      health_write_since,
    );
  });
}

/** For a weight Health gave: it isn't saved there a second time. For use inside the transaction that writes it. */
export async function skipHealthWeight(db: Db, id: string): Promise<void> {
  await db.runAsync("DELETE FROM health_change WHERE tbl = 'body_weight' AND row_id = ?", id);
}

/** How many changes are waiting to be saved. */
export async function countHealthChanges(db: Db): Promise<number> {
  return (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM health_change'))?.n ?? 0;
}

export type HealthChanges = {
  /** How far through what's waiting these go: what to clear once they're saved. */
  last: number;
  workouts: HealthWorkout[];
  weights: HealthWeight[];
};

/**
 * The finished workouts and weights waiting to be saved, as they are now, deleted ones among them;
 * null with nothing waiting. Anything logged before saving reaches back to is left out.
 */
export async function getHealthChanges(db: Db): Promise<HealthChanges | null> {
  // Read in turn, so rows a transaction hasn't committed yet aren't saved.
  return exclusive(db, async () => {
    const last = (await db.getFirstAsync<{ last: number | null }>('SELECT MAX(id) AS last FROM health_change'))?.last;
    if (last == null) return null;
    const { health_write_since: since } = await getSettings(db);
    const waiting = (table: string) => `SELECT row_id FROM health_change WHERE tbl = '${table}' AND id <= ?`;
    const rows = await db.getAllAsync<Omit<HealthWorkout, 'heart'> & { heart: string | null }>(
      `SELECT w.id, w.name, w.started_at, w.ended_at, w.updated_at, w.deleted_at, h.samples AS heart
       FROM workout w LEFT JOIN workout_heart h ON h.workout_id = w.id
       WHERE w.ended_at IS NOT NULL AND w.started_at >= ? AND w.id IN (${waiting('workout')})
         AND w.id NOT IN (SELECT workout_id FROM health_by_watch)`,
      since,
      last,
    );
    const workouts = rows.map(({ heart, ...workout }) => ({ ...workout, heart: heart === null ? null : readSamples(heart) }));
    const weights = await db.getAllAsync<HealthWeight>(
      `SELECT id, kg, logged_at, updated_at, deleted_at FROM body_weight
       WHERE logged_at >= ? AND id IN (${waiting('body_weight')})`,
      since,
      last,
    );
    return { last, workouts, weights };
  });
}

/** Forgets the changes up to `last`, now they're saved. Later ones, made meanwhile, stay. */
export async function clearHealthChanges(db: Db, last: number): Promise<void> {
  await db.runAsync('DELETE FROM health_change WHERE id <= ?', last);
}
