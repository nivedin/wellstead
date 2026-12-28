import type { Review, ReviewChange } from '../lib/ai-protocol';
import { addDays, startOfDay, startOfWeek } from '../lib/days';
import type { ReminderTime } from '../lib/reminder-times';
import { reviewWeek, type ReviewExercise, type ReviewTemplateInput, type WeekReview } from '../lib/review';

import { newId } from './id';
import { getMuscleLog } from './recommend';
import { getSchedule, writeScheduleDay } from './schedule';
import { getSettings } from './settings';
import { transaction } from './transaction';
import type { Db } from './types';

/** A review as it's kept for its week: the facts, and once Claude has answered, its changes. */
export type StoredReview = { week: WeekReview; review: Review | null; done: boolean };

/** Lifts are judged over this many weeks; swaps come from exercises done in this many days. */
const STALL_WEEKS = 8;
const RECENT_DAYS = 84;

/** On Sunday the week's review is ready from this hour, or from its reminder's time if that's earlier. */
const READY_HOUR = 18;

/** The Monday of the week a review at `now` looks back on: from Sunday evening the one ending, before that the last. */
export function reviewedWeek(now: number, reminder: ReminderTime | null = null): number {
  const monday = startOfWeek(startOfDay(now));
  const sunday = new Date(addDays(monday, 6));
  const early = reminder !== null && reminder.hour < READY_HOUR;
  sunday.setHours(early ? reminder.hour : READY_HOUR, early ? reminder.minute : 0);
  return now >= sunday.getTime() ? monday : addDays(monday, -7);
}

/** The week's facts, worked out now. */
export async function computeWeekReview(db: Db, weekStart: number): Promise<WeekReview> {
  const settings = await getSettings(db);
  const weekEnd = addDays(weekStart, 7);

  const week = (await getMuscleLog(db, weekStart)).filter((entry) => entry.at < weekEnd);
  const trainingDays = (
    await db.getAllAsync<{ at: number }>(
      `SELECT started_at AS at FROM workout
       WHERE ended_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ? AND started_at < ?`,
      addDays(weekStart, -7),
      weekEnd,
    )
  ).map((w) => startOfDay(w.at));

  // Estimated one-rep max by Epley's formula, from sets of 12 reps or fewer, where it holds.
  const bests = await db.getAllAsync<{ exercise_id: string; at: number; kg: number }>(
    `SELECT we.exercise_id, w.started_at AS at, MAX(ws.weight_kg * (1 + ws.reps / 30.0)) AS kg
     FROM workout w
     JOIN workout_exercise we ON we.workout_id = w.id AND we.deleted_at IS NULL
     JOIN exercise e ON e.id = we.exercise_id AND e.kind = 'weight_reps'
     JOIN workout_set ws ON ws.workout_exercise_id = we.id AND ws.deleted_at IS NULL
       AND ws.completed_at IS NOT NULL AND ws.tag IN ('normal', 'failure')
       AND ws.weight_kg > 0 AND ws.reps BETWEEN 1 AND 12
     WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND w.started_at >= ? AND w.started_at < ?
     GROUP BY we.id`,
    addDays(weekEnd, -7 * STALL_WEEKS),
    weekEnd,
  );

  // The plan is the weekly schedule, or without one, the templates the week's workouts were started from.
  const schedule = await getSchedule(db);
  const templateIds =
    schedule.size > 0
      ? [...new Set(schedule.values())]
      : (
          await db.getAllAsync<{ id: string }>(
            `SELECT DISTINCT t.id FROM workout w JOIN template t ON t.id = w.template_id AND t.deleted_at IS NULL
             WHERE w.ended_at IS NOT NULL AND w.deleted_at IS NULL AND w.started_at >= ? AND w.started_at < ?
             ORDER BY w.started_at`,
            weekStart,
            weekEnd,
          )
        ).map((t) => t.id);
  const templates: ReviewTemplateInput[] = [];
  for (const id of templateIds) {
    const template = await db.getFirstAsync<{ name: string }>(
      'SELECT name FROM template WHERE id = ? AND deleted_at IS NULL',
      id,
    );
    if (!template) continue;
    const exercises = await db.getAllAsync<ReviewTemplateInput['exercises'][number]>(
      `SELECT e.id, e.name, e.muscle, e.equipment, e.kind, COUNT(ts.id) AS sets, MAX(ts.reps) AS reps
       FROM template_exercise te
       JOIN exercise e ON e.id = te.exercise_id
       LEFT JOIN template_set ts ON ts.template_exercise_id = te.id AND ts.deleted_at IS NULL AND ts.tag != 'warmup'
       WHERE te.template_id = ? AND te.deleted_at IS NULL
       GROUP BY te.id
       ORDER BY te.position`,
      id,
    );
    templates.push({ id, name: template.name, exercises });
  }

  const candidates = await db.getAllAsync<ReviewExercise & { recent: number }>(
    `SELECT e.id, e.name, e.muscle, e.equipment, e.kind,
       EXISTS (
         SELECT 1 FROM workout_exercise we JOIN workout w ON w.id = we.workout_id
         WHERE we.exercise_id = e.id AND we.deleted_at IS NULL AND w.deleted_at IS NULL AND w.started_at >= ?
       ) AS recent
     FROM exercise e
     WHERE e.deleted_at IS NULL AND e.muscle NOT IN ('cardio', 'full_body')`,
    addDays(weekEnd, -RECENT_DAYS),
  );

  const workouts = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM workout
     WHERE ended_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ? AND started_at < ?`,
    weekStart,
    weekEnd,
  );

  return reviewWeek({
    goal: settings.training_goal,
    unit: settings.unit,
    weekStart,
    week,
    workouts: workouts?.n ?? 0,
    trainingDays,
    bests,
    schedule: new Map([...schedule].filter(([, id]) => templates.some((t) => t.id === id))),
    templates,
    candidates: candidates.map((c) => ({ ...c, recent: c.recent === 1 })),
  });
}

/** The review kept for the week, if one is. */
export async function getStoredReview(db: Db, weekStart: number): Promise<StoredReview | null> {
  const row = await db.getFirstAsync<{ data: string; done_at: number | null }>(
    'SELECT data, done_at FROM weekly_review WHERE week_start = ?',
    weekStart,
  );
  if (!row) return null;
  const { week, review } = JSON.parse(row.data) as { week: WeekReview; review: Review | null };
  return { week, review, done: row.done_at !== null };
}

/** Keeps the week's facts and Claude's answer, so the review reads the same all week. */
export async function storeReview(db: Db, weekStart: number, week: WeekReview, review: Review | null): Promise<void> {
  await db.runAsync(
    `INSERT INTO weekly_review (week_start, data) VALUES (?, ?)
     ON CONFLICT (week_start) DO UPDATE SET data = excluded.data`,
    weekStart,
    JSON.stringify({ week, review }),
  );
}

/** Marks the week's review as dealt with, so Today stops showing it. Keeps its facts if none are stored yet. */
export async function finishReview(db: Db, weekStart: number, week: WeekReview): Promise<void> {
  await db.runAsync(
    `INSERT INTO weekly_review (week_start, data, done_at) VALUES (?, ?, ?)
     ON CONFLICT (week_start) DO UPDATE SET done_at = excluded.done_at`,
    weekStart,
    JSON.stringify({ week, review: null }),
    Date.now(),
  );
}

/** What Today shows for the week reviewed: nothing once it's dealt with, or when nothing was trained. */
export async function getReviewCard(db: Db, weekStart: number): Promise<WeekReview | null> {
  const stored = await getStoredReview(db, weekStart);
  if (stored) return stored.done ? null : stored.week;
  const trained = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM workout
     WHERE ended_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ? AND started_at < ?`,
    weekStart,
    addDays(weekStart, 7),
  );
  return trained && trained.n > 0 ? computeWeekReview(db, weekStart) : null;
}

/**
 * Makes `changes`, picked from the week's review, to the templates and schedule, then marks the review
 * dealt with. A template or exercise that has gone since is passed over.
 */
export async function applyReview(db: Db, weekStart: number, week: WeekReview, changes: ReviewChange[]): Promise<void> {
  const now = Date.now();
  await transaction(db, async () => {
    for (const change of changes) {
      if (change.kind === 'move_day') {
        const plan = await getSchedule(db);
        const templateId = plan.get(change.from);
        // A workout planned on that day since stays there.
        if (!templateId || plan.has(change.to)) continue;
        await writeScheduleDay(db, change.from, null, now);
        await writeScheduleDay(db, change.to, templateId, now);
        continue;
      }
      if (change.kind === 'add_exercise') {
        const templateId = week.templateIds[change.template];
        const exerciseId = week.exerciseIds[change.exercise];
        const template = await db.getFirstAsync<{ position: number }>(
          `SELECT COALESCE(MAX(te.position), -1) AS position FROM template t
           LEFT JOIN template_exercise te ON te.template_id = t.id AND te.deleted_at IS NULL
           WHERE t.id = ? AND t.deleted_at IS NULL GROUP BY t.id`,
          templateId,
        );
        const exercise = await db.getFirstAsync(
          'SELECT 1 FROM exercise WHERE id = ? AND deleted_at IS NULL',
          exerciseId,
        );
        if (!template || !exercise) continue;
        const entryId = newId();
        await db.runAsync(
          `INSERT INTO template_exercise (id, template_id, exercise_id, position, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          entryId,
          templateId,
          exerciseId,
          template.position + 1,
          now,
          now,
        );
        for (let i = 0; i < change.sets; i++) {
          await db.runAsync(
            `INSERT INTO template_set (id, template_exercise_id, position, tag, reps, created_at, updated_at)
             VALUES (?, ?, ?, 'normal', ?, ?, ?)`,
            newId(),
            entryId,
            i,
            change.reps,
            now,
            now,
          );
        }
        continue;
      }
      const entry = await db.getFirstAsync<{ id: string }>(
        `SELECT id FROM template_exercise
         WHERE template_id = ? AND exercise_id = ? AND deleted_at IS NULL ORDER BY position LIMIT 1`,
        week.templateIds[change.template],
        week.exerciseIds[change.exercise],
      );
      if (!entry) continue;
      if (change.kind === 'swap') {
        // Last time's weights were for the old exercise; a workout starts the new one from its own.
        await db.runAsync(
          'UPDATE template_exercise SET exercise_id = ?, updated_at = ? WHERE id = ?',
          week.exerciseIds[change.to],
          now,
          entry.id,
        );
        await db.runAsync(
          'UPDATE template_set SET weight_kg = NULL, updated_at = ? WHERE template_exercise_id = ? AND deleted_at IS NULL',
          now,
          entry.id,
        );
      } else if (change.kind === 'add_sets') {
        const last = await db.getFirstAsync<{
          position: number;
          tag: string;
          reps: number | null;
          seconds: number | null;
        }>(
          `SELECT position, tag, reps, seconds FROM template_set
           WHERE template_exercise_id = ? AND deleted_at IS NULL AND tag != 'warmup'
           ORDER BY position DESC LIMIT 1`,
          entry.id,
        );
        const top = await db.getFirstAsync<{ position: number }>(
          'SELECT COALESCE(MAX(position), -1) AS position FROM template_set WHERE template_exercise_id = ? AND deleted_at IS NULL',
          entry.id,
        );
        for (let i = 1; i <= change.sets; i++) {
          await db.runAsync(
            `INSERT INTO template_set (id, template_exercise_id, position, tag, weight_kg, reps, seconds, created_at, updated_at)
             VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
            newId(),
            entry.id,
            (top?.position ?? -1) + i,
            last?.tag ?? 'normal',
            last?.reps ?? null,
            last?.seconds ?? null,
            now,
            now,
          );
        }
      } else {
        await db.runAsync(
          `UPDATE template_set SET deleted_at = ?1, updated_at = ?1
           WHERE id IN (
             SELECT id FROM template_set
             WHERE template_exercise_id = ?2 AND deleted_at IS NULL AND tag != 'warmup'
             ORDER BY position DESC LIMIT ?3
           )`,
          now,
          entry.id,
          change.sets,
        );
      }
    }
    await db.runAsync(
      `INSERT INTO weekly_review (week_start, data, done_at) VALUES (?, ?, ?)
       ON CONFLICT (week_start) DO UPDATE SET done_at = excluded.done_at`,
      weekStart,
      JSON.stringify({ week, review: null }),
      now,
    );
  });
}
