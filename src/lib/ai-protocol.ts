/**
 * What the phone and the server exchange for Wellstead Plus. The phone sends training data only, never a
 * name or email; the server asks Claude and answers with a proposal the phone applies once it's accepted.
 */
import {
  equipments,
  muscles,
  trainingGoals,
  type Equipment,
  type ExerciseKind,
  type Muscle,
  type TrainingGoal,
} from '../db/enums';

export const experiences = ['beginner', 'intermediate', 'advanced'] as const;
export type Experience = (typeof experiences)[number];

const kinds: readonly ExerciseKind[] = ['weight_reps', 'bodyweight_reps', 'duration'];

/** An exercise a program may use. A program names it by its place in the request's list. */
export type AiExercise = { name: string; muscle: Muscle; equipment: Equipment; kind: ExerciseKind };

export type ProgramRequest = {
  goal: TrainingGoal;
  /** Training days a week. */
  days: number;
  experience: Experience;
  /** Those the person has the equipment for. */
  exercises: AiExercise[];
};

export type ProgramExercise = {
  /** Its place in the request's `exercises`. */
  exercise: number;
  sets: number;
  /** Null for a timed exercise. */
  reps: number | null;
  /** Null unless it's timed. */
  seconds: number | null;
  rest_seconds: number;
};

export type ProgramWorkout = { name: string; exercises: ProgramExercise[] };

export type Program = {
  name: string;
  workouts: ProgramWorkout[];
  /** Which workout each training day is, by its place in `workouts`; 0 is Sunday. */
  week: { weekday: number; workout: number }[];
};

export const MIN_DAYS = 2;
export const MAX_DAYS = 6;
export const MAX_EXERCISES = 500;

/** The most the server reads of an AI request. */
export const AI_BYTES = 64 * 1024;

const isText = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const isWhole = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T>(list: readonly T[], v: unknown): v is T => list.includes(v as T);

function isAiExercise(v: unknown): v is AiExercise {
  return (
    isObject(v) &&
    isText(v.name, 100) &&
    oneOf(muscles, v.muscle) &&
    oneOf(equipments, v.equipment) &&
    oneOf(kinds, v.kind)
  );
}

/** Whether the server takes `body` as a program request. The phone sends nothing else. */
export function isProgramRequest(body: unknown): body is ProgramRequest {
  return (
    isObject(body) &&
    oneOf(trainingGoals, body.goal) &&
    isWhole(body.days, MIN_DAYS, MAX_DAYS) &&
    oneOf(experiences, body.experience) &&
    Array.isArray(body.exercises) &&
    body.exercises.length > 0 &&
    body.exercises.length <= MAX_EXERCISES &&
    body.exercises.every(isAiExercise)
  );
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));

/**
 * `value` as a program for `request`, its numbers kept within sense; null when it can't be one: an
 * exercise not in the list, a day planned twice, or other than the days asked for.
 */
export function checkProgram(value: unknown, request: ProgramRequest): Program | null {
  if (!isObject(value) || !isText(value.name, 60) || !Array.isArray(value.workouts) || !Array.isArray(value.week)) {
    return null;
  }
  if (value.workouts.length === 0 || value.workouts.length > request.days) return null;

  const workouts: ProgramWorkout[] = [];
  for (const w of value.workouts) {
    if (!isObject(w) || !isText(w.name, 40) || !Array.isArray(w.exercises)) return null;
    if (w.exercises.length === 0 || w.exercises.length > 12) return null;
    const exercises: ProgramExercise[] = [];
    for (const e of w.exercises) {
      if (!isObject(e) || !isWhole(e.exercise, 0, request.exercises.length - 1)) return null;
      if (typeof e.sets !== 'number' || typeof e.rest_seconds !== 'number') return null;
      const timed = request.exercises[e.exercise].kind === 'duration';
      const amount = timed ? e.seconds : e.reps;
      if (typeof amount !== 'number' || !(amount > 0)) return null;
      exercises.push({
        exercise: e.exercise,
        sets: clamp(e.sets, 1, 10),
        reps: timed ? null : clamp(amount, 1, 100),
        seconds: timed ? clamp(amount, 5, 3600) : null,
        rest_seconds: clamp(e.rest_seconds / 15, 0, 40) * 15,
      });
    }
    workouts.push({ name: w.name.trim(), exercises });
  }

  const week: Program['week'] = [];
  for (const d of value.week) {
    if (!isObject(d) || !isWhole(d.weekday, 0, 6) || !isWhole(d.workout, 0, workouts.length - 1)) return null;
    if (week.some((planned) => planned.weekday === d.weekday)) return null;
    week.push({ weekday: d.weekday, workout: d.workout });
  }
  if (week.length !== request.days) return null;
  // A workout no day is for would be written for nothing.
  if (workouts.some((_, i) => !week.some((d) => d.workout === i))) return null;
  week.sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7));

  return { name: value.name.trim(), workouts, week };
}
