import { cleanHeart, clipHeart, type HeartSample } from '../lib/heart';
import type { WatchHeart } from '../lib/watch-sync';
import type { Db } from './types';

/** How long heart rate waits for a workout this phone doesn't have yet, counted from its newest reading. */
const WAIT_FOR_WORKOUT = 30 * 24 * 60 * 60 * 1000;

/**
 * Takes in a watch's heart rate for one workout; safe to repeat. True once there's nothing more to do
 * with it, so it can be forgotten. It waits for its workout to be here and finished. Stored as
 * cleaned, not clipped: readers clip to the workout's times as they are then.
 */
export async function applyWatchHeart(db: Db, doc: WatchHeart, now = Date.now()): Promise<boolean> {
  const samples = cleanHeart(doc.samples);
  const workout = await db.getFirstAsync<{ ended_at: number | null; deleted_at: number | null }>(
    'SELECT ended_at, deleted_at FROM workout WHERE id = ?',
    doc.workout_id,
  );
  if (!workout) return samples.length === 0 || now - samples[samples.length - 1][0] > WAIT_FOR_WORKOUT;
  if (workout.deleted_at != null) return true;
  if (workout.ended_at == null) return false;
  if (samples.length < 2) return true;
  // A repeat, or a second watch's for the same workout, changes nothing.
  await db.runAsync(
    'INSERT OR IGNORE INTO workout_heart (workout_id, samples, created_at) VALUES (?, ?, ?)',
    doc.workout_id,
    JSON.stringify(samples),
    now,
  );
  return true;
}

/** The workout's heart rate within its times now, or null with none there. */
export async function getWorkoutHeart(
  db: Db,
  workout: { id: string; started_at: number; ended_at: number | null },
): Promise<HeartSample[] | null> {
  if (workout.ended_at == null) return null;
  const row = await db.getFirstAsync<{ samples: string }>(
    'SELECT samples FROM workout_heart WHERE workout_id = ?',
    workout.id,
  );
  if (!row) return null;
  const samples = clipHeart(readSamples(row.samples), workout.started_at, workout.ended_at);
  return samples.length > 0 ? samples : null;
}

/** Stored samples, read back; nothing for a row that can't be read. */
export function readSamples(json: string): HeartSample[] {
  try {
    return cleanHeart(JSON.parse(json));
  } catch {
    return [];
  }
}

/**
 * Removes heart rate whose workout is gone or deleted. Only safe once every workout this phone will
 * have is here: signing in deletes them all outright and brings them back over the syncs after.
 */
export async function dropOrphanHearts(db: Db): Promise<void> {
  await db.runAsync('DELETE FROM workout_heart WHERE workout_id NOT IN (SELECT id FROM workout WHERE deleted_at IS NULL)');
}
