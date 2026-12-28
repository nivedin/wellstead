import {
  MAX_EXERCISES,
  MAX_NAME,
  type AiExercise,
  type PastedExercise,
  type PastedProgram,
  type PastedWorkout,
  type Program,
} from '../lib/ai-protocol';

import { newId } from './id';
import { writeScheduleDay } from './schedule';
import { saveTemplate, writeTemplate, type TemplateDraft } from './templates';
import { transaction } from './transaction';
import type { Db, Equipment, Exercise } from './types';
import { startWritten } from './workouts';

/** Exercises a program may use: those for the equipment chosen, without cardio, by name. */
export async function listProgramExercises(db: Db, equipment: readonly Equipment[]): Promise<Exercise[]> {
  return db.getAllAsync<Exercise>(
    `SELECT * FROM exercise
     WHERE deleted_at IS NULL AND muscle != 'cardio' AND equipment IN (SELECT value FROM json_each(?))
     ORDER BY name COLLATE NOCASE`,
    JSON.stringify(equipment),
  );
}

/** What a request says of each exercise: nothing that's the person's but the names they gave their own. As much as the server takes. */
export const toAiExercises = (exercises: Exercise[]): AiExercise[] =>
  exercises
    .slice(0, MAX_EXERCISES)
    .map(({ name, muscle, equipment, kind }) => ({ name: name.slice(0, MAX_NAME), muscle, equipment, kind }));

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

/** The whole library, for matching a pasted program against, by name. */
export async function listLibrary(db: Db): Promise<Exercise[]> {
  return db.getAllAsync<Exercise>('SELECT * FROM exercise WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE');
}

/** Training days for `count` workouts with no weekdays of their own, spread through the week; 0 is Sunday. */
export function spreadWeek(count: number): { weekday: number; workout: number }[] {
  const days = [[1], [1, 4], [1, 3, 5], [1, 2, 4, 5], [1, 2, 3, 5, 6], [1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6, 0]][
    Math.min(7, Math.max(1, count)) - 1
  ];
  return days.map((weekday, workout) => ({ weekday, workout }));
}

/**
 * Writes a pasted program: a folder named for it holding a template for each workout, with the sets, reps,
 * weights, supersets and notes written, and, when `week` is given, the weekly schedule, which it replaces. `chosen` is each
 * workout's exercises in order. Answers with the folder's id.
 */
export async function applyPasted(
  db: Db,
  program: PastedProgram,
  chosen: Exercise[][],
  week: PastedProgram['week'] | null,
): Promise<string> {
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
          exercises: templateExercises(workout.exercises, chosen[i]),
        },
        now,
      );
    }
    if (week) {
      for (let weekday = 0; weekday < 7; weekday++) {
        const day = week.find((d) => d.weekday === weekday);
        await writeScheduleDay(db, weekday, day ? templateIds[day.workout] : null, now);
      }
    }
  });
  return folderId;
}

/** Writes one copied workout as a template, in no folder. Answers with its id. */
export async function saveCopied(db: Db, workout: PastedWorkout, chosen: Exercise[]): Promise<string> {
  const id = newId();
  await saveTemplate(db, {
    id,
    folder_id: null,
    name: workout.name,
    notes: '',
    exercises: templateExercises(workout.exercises, chosen),
  });
  return id;
}

/** Starts one copied workout now, without a template. */
export const startCopied = (db: Db, workout: PastedWorkout, chosen: Exercise[]): Promise<string> =>
  startWritten(db, workout.name, templateExercises(workout.exercises, chosen));

/** A pasted workout's exercises as a template holds them; each superset group gets one id its exercises share. */
function templateExercises(pasted: PastedExercise[], chosen: Exercise[]): TemplateDraft['exercises'] {
  const groups = new Map<string, string>();
  return pasted.map((e, j) => {
    const { id, kind } = chosen[j];
    const timed = kind === 'duration';
    if (e.superset && !groups.has(e.superset)) groups.set(e.superset, newId());
    return {
      id: newId(),
      exercise_id: id,
      superset_id: e.superset ? groups.get(e.superset)! : null,
      rest_seconds: e.rest_seconds,
      notes: e.note ?? '',
      sets: e.sets.map((set) => ({
        id: newId(),
        tag: set.tag,
        weight_kg: kind === 'weight_reps' ? set.weight_kg : null,
        reps: timed ? null : set.reps,
        seconds: timed ? set.seconds : null,
      })),
    };
  });
}

