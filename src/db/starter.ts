import { findExerciseByName } from './exercises';
import { newId } from './id';
import { writeScheduleDay } from './schedule';
import { newTemplateDraft, writeTemplate } from './templates';
import { transaction } from './transaction';
import type { Db } from './types';

/** A whole-body workout on machines and dumbbells, which most gyms have and a beginner learns safely. */
export const STARTER = {
  name: 'Full Body',
  exercises: [
    'Leg Press (Machine)',
    'Bench Press (Dumbbell)',
    'Lat Pulldown (Cable)',
    'Seated Overhead Press (Dumbbell)',
    'Romanian Deadlift (Dumbbell)',
  ],
  sets: 3,
  reps: 10,
  /** Days from the first: three a week, never two in a row. */
  days: [0, 2, 4],
};

/**
 * Gives someone with nothing yet a workout to start with: the starter as a template of their own,
 * planned for `today` (the start of a day) and every other day after it. Weights are left for the
 * first time to set. Nothing happens once there's any template or workout, as after a restore.
 */
export async function addStarter(db: Db, today: number): Promise<void> {
  await transaction(db, async () => {
    const taken = await db.getFirstAsync<{ any: number }>(
      `SELECT EXISTS (SELECT 1 FROM template WHERE deleted_at IS NULL)
           OR EXISTS (SELECT 1 FROM workout WHERE deleted_at IS NULL) AS any`,
    );
    if (taken?.any) return;

    const draft = { ...newTemplateDraft(), name: STARTER.name };
    for (const name of STARTER.exercises) {
      const exercise = await findExerciseByName(db, name);
      if (!exercise) continue;
      draft.exercises.push({
        id: newId(),
        exercise_id: exercise.id,
        superset_id: null,
        rest_seconds: null,
        notes: '',
        sets: Array.from({ length: STARTER.sets }, () => ({
          id: newId(),
          tag: 'normal' as const,
          weight_kg: null,
          reps: STARTER.reps,
          seconds: null,
        })),
      });
    }
    if (draft.exercises.length === 0) return;

    const now = Date.now();
    await writeTemplate(db, draft, now);
    const weekday = new Date(today).getDay();
    for (const day of STARTER.days) await writeScheduleDay(db, (weekday + day) % 7, draft.id, now);
  });
}
