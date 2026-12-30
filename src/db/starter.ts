import { daysFor, planFor, type Answers, type Plan } from '../lib/onboarding/plan';

import { writeBodyWeight } from './body-weight';
import { findExerciseByName } from './exercises';
import { skipHealthWeight } from './health-write';
import { newId } from './id';
import { writeScheduleDay } from './schedule';
import { writeSetting } from './settings';
import { newTemplateDraft, writeTemplate } from './templates';
import { transaction } from './transaction';
import type { Db } from './types';

/** Whether there's any template or workout yet. */
export async function hasNone(db: Db): Promise<boolean> {
  const taken = await db.getFirstAsync<{ any: number }>(
    `SELECT EXISTS (SELECT 1 FROM template WHERE deleted_at IS NULL)
         OR EXISTS (SELECT 1 FROM workout WHERE deleted_at IS NULL) AS any`,
  );
  return !taken?.any;
}

/**
 * Gives someone with nothing yet the plan their answers made: its workouts as templates of their own, each on its
 * days. Weights are left for the first time to set. Nothing happens once there's any template or workout, as after a
 * restore.
 */
export async function addStarter(db: Db, plan: Plan): Promise<void> {
  await transaction(db, async () => {
    if (!(await hasNone(db))) return;

    const now = Date.now();
    const ids: string[] = [];
    for (const { name, exercises } of plan.templates) {
      const draft = { ...newTemplateDraft(), name };
      for (const planned of exercises) {
        const exercise = await findExerciseByName(db, planned.name);
        if (!exercise) continue;
        draft.exercises.push({
          id: newId(),
          exercise_id: exercise.id,
          superset_id: null,
          rest_seconds: null,
          notes: '',
          sets: Array.from({ length: planned.sets }, () => ({
            id: newId(),
            tag: 'normal' as const,
            weight_kg: null,
            reps: planned.reps,
            seconds: planned.seconds,
          })),
        });
      }
      await writeTemplate(db, draft, now);
      ids.push(draft.id);
    }
    for (const { weekday, template } of plan.schedule) await writeScheduleDay(db, weekday, ids[template], now);
  });
}

/** Keeps what onboarding was told, and makes the plan from it. What was skipped stays as it was. */
export async function saveAnswers(db: Db, answers: Answers): Promise<void> {
  const { name, goal, kg, known, grams, tells } = answers;
  await transaction(db, async () => {
    if (name.trim()) await writeSetting(db, 'name', name.trim());
    if (goal) await writeSetting(db, 'training_goal', goal);
    if (grams !== null) await writeSetting(db, 'protein_goal', grams);
    if (tells) {
      await writeSetting(db, 'rest_alerts', tells.rest);
      await writeSetting(db, 'evening_reminder', tells.tomorrow);
      await writeSetting(db, 'protein_reminder', tells.protein);
      if (tells.rest) await writeSetting(db, 'alarms_due', true);
    }
    if (kg === null) return;
    const id = await writeBodyWeight(db, kg, Date.now());
    if (known) await skipHealthWeight(db, id);
  });
  await addStarter(db, planFor({ ...answers, days: daysFor(answers) }, new Date().getDay()));
}
