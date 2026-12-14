import type { AiExercise, Program } from '../lib/ai-protocol';

import { newId } from './id';
import { writeScheduleDay } from './schedule';
import { writeTemplate } from './templates';
import { transaction } from './transaction';
import type { Db, Equipment, Exercise } from './types';

/** Exercises a program may use: those for the equipment chosen, without cardio, by name. */
export async function listProgramExercises(db: Db, equipment: readonly Equipment[]): Promise<Exercise[]> {
  return db.getAllAsync<Exercise>(
    `SELECT * FROM exercise
     WHERE deleted_at IS NULL AND muscle != 'cardio' AND equipment IN (SELECT value FROM json_each(?))
     ORDER BY name COLLATE NOCASE`,
    JSON.stringify(equipment),
  );
}

/** What a program request says of each exercise: nothing that's the person's but the names they gave their own. */
export const toAiExercises = (exercises: Exercise[]): AiExercise[] =>
  exercises.map(({ name, muscle, equipment, kind }) => ({ name, muscle, equipment, kind }));

/**
 * Writes the program: a folder named for it holding a template for each workout, and the weekly schedule,
 * which it replaces. `exercises` is the list the program was asked for with. Sets are left without a
 * weight, so a workout starts each one from last time. Answers with the folder's id.
 */
export async function applyProgram(db: Db, program: Program, exercises: Exercise[]): Promise<string> {
  const folderId = newId();
  const templateIds = program.workouts.map(() => newId());
  const now = Date.now();
  await transaction(db, async () => {
    await db.runAsync(
      `INSERT INTO template_folder (id, name, position, created_at, updated_at)
       VALUES (?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM template_folder), ?, ?)`,
      folderId,
      program.name,
      now,
      now,
    );
    for (const [i, workout] of program.workouts.entries()) {
      await writeTemplate(
        db,
        {
          id: templateIds[i],
          folder_id: folderId,
          name: workout.name,
          notes: '',
          exercises: workout.exercises.map((e) => ({
            id: newId(),
            exercise_id: exercises[e.exercise].id,
            superset_id: null,
            rest_seconds: e.rest_seconds,
            notes: '',
            sets: Array.from({ length: e.sets }, () => ({
              id: newId(),
              tag: 'normal' as const,
              weight_kg: null,
              reps: e.reps,
              seconds: e.seconds,
            })),
          })),
        },
        now,
      );
    }
    for (let weekday = 0; weekday < 7; weekday++) {
      const day = program.week.find((d) => d.weekday === weekday);
      await writeScheduleDay(db, weekday, day ? templateIds[day.workout] : null, now);
    }
  });
  return folderId;
}
