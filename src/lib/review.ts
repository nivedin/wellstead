import type { Equipment, ExerciseKind, Muscle, TrainingGoal, Unit } from '@/db/types';

import {
  mainMuscles,
  MAX_BESTS,
  MAX_NAME,
  MAX_TEMPLATE_EXERCISES,
  MAX_TEMPLATES,
  setRange,
  type AiExercise,
  type MainMuscle,
  type ReviewMuscle,
  type ReviewRequest,
  type ReviewStall,
} from './ai-protocol';
import { addDays } from './days';
import { isCompound } from './muscle-work';
import { setsPerMuscle, type ExerciseWork } from './recommend';
import { fromDisplayWeight } from './units';

/** Sessions of a lift before a stall can be told from noise. */
const SESSIONS_FOR_STALL = 4;
/** A stall is this many sessions without a new best. */
const STALLED_SESSIONS = 3;
/** Sets past the top of the range before it's worth saying. */
const TOO_MANY = 4;
/** Other exercises offered for each stalled lift or short muscle. */
const OFFERED = 6;

export type ReviewExercise = { id: string; name: string; muscle: Muscle; equipment: Equipment; kind: ExerciseKind };
export type ReviewTemplateInput = {
  id: string;
  name: string;
  exercises: (ReviewExercise & { sets: number; reps: number | null })[];
};

export type ReviewInput = {
  goal: TrainingGoal;
  unit: Unit;
  /** Local midnight on the Monday of the week reviewed. */
  weekStart: number;
  /** Each exercise in a finished workout of the week, with its working sets. */
  week: ExerciseWork[];
  /** Finished workouts in the week. */
  workouts: number;
  /** Day starts of finished workouts in the week and the week before. */
  trainingDays: number[];
  /** Each session of a weighted lift: its best estimated one-rep max in kg, up to the week's end. */
  bests: { exercise_id: string; at: number; kg: number }[];
  /** Weekday to template, as the weekly schedule plans it. */
  schedule: Map<number, string>;
  /** The templates the schedule plans, or with none planned, those done in the week. */
  templates: ReviewTemplateInput[];
  /** Exercises a stalled lift could become, those done in the last twelve weeks marked `recent`. */
  candidates: (ReviewExercise & { recent: boolean })[];
};

export type WeekReview = {
  /** Whether anything is worth asking Claude about. */
  flagged: boolean;
  /** Main muscles whose sets are out of range in what was done and what's planned alike. */
  off: MainMuscle[];
  /** Finished workouts in the week, and their working sets. Missing from reviews kept before they were. */
  workouts?: number;
  sets?: number;
  request: ReviewRequest;
  /** The ids behind the request's numbered templates and exercises, to apply what comes back. */
  templateIds: string[];
  exerciseIds: string[];
};

const oneDecimal = (n: number) => Math.round(n * 10) / 10;

/** The week's facts, as the review sends them, and whether any of them is worth a change. */
export function reviewWeek(input: ReviewInput): WeekReview {
  const [low, high] = setRange[input.goal];

  const done = new Map(setsPerMuscle(input.week));
  const plannedWork: ExerciseWork[] = [];
  const byId = new Map(input.templates.map((t) => [t.id, t]));
  for (const templateId of input.schedule.values()) {
    for (const e of byId.get(templateId)?.exercises ?? []) {
      plannedWork.push({ name: e.name, muscle: e.muscle, sets: e.sets });
    }
  }
  const planned = input.schedule.size > 0 ? new Map(setsPerMuscle(plannedWork)) : null;
  const muscles: ReviewMuscle[] = mainMuscles.map((muscle) => ({
    muscle,
    done: oneDecimal(done.get(muscle) ?? 0),
    planned: planned ? oneDecimal(planned.get(muscle) ?? 0) : null,
  }));
  const offMuscles = muscles.filter(
    (m) =>
      (m.done < low && (m.planned === null || m.planned < low)) ||
      (m.done > high + TOO_MANY && (m.planned === null || m.planned > high + TOO_MANY)),
  );

  // Exercises are numbered as the templates first name them, then the swaps offered.
  const exercises: AiExercise[] = [];
  const exerciseIds: string[] = [];
  const indexOf = (e: ReviewExercise) => {
    let i = exerciseIds.indexOf(e.id);
    if (i < 0) {
      i = exerciseIds.push(e.id) - 1;
      exercises.push({ name: e.name.slice(0, MAX_NAME), muscle: e.muscle, equipment: e.equipment, kind: e.kind });
    }
    return i;
  };
  // As much as the server takes.
  const sent = input.templates
    .slice(0, MAX_TEMPLATES)
    .map((t) => ({ ...t, exercises: t.exercises.slice(0, MAX_TEMPLATE_EXERCISES) }));
  const templates = sent.map((t) => ({
    name: t.name.slice(0, MAX_NAME),
    exercises: t.exercises.map((e) => ({ exercise: indexOf(e), sets: e.sets, reps: e.reps })),
  }));
  const planExercises = new Map(sent.flatMap((t) => t.exercises.map((e) => [e.id, e] as const)));

  const weekEnd = addDays(input.weekStart, 7);
  const stalled: ReviewExercise[] = [];
  const stalls: ReviewStall[] = [];
  for (const [id, exercise] of planExercises) {
    if (exercise.kind !== 'weight_reps') continue;
    const sessions = input.bests
      .filter((b) => b.exercise_id === id && b.at < weekEnd)
      .sort((a, b) => a.at - b.at)
      .map((b) => b.kg);
    if (sessions.length < SESSIONS_FOR_STALL) continue;
    const before = Math.max(...sessions.slice(0, -STALLED_SESSIONS));
    const recent = Math.max(...sessions.slice(-STALLED_SESSIONS));
    if (recent > before) continue;
    stalled.push(exercise);
    stalls.push({
      exercise: indexOf(exercise),
      // Rounded once, from the exact weight: 100 kg is 220 lb, not 220.5 rounded up.
      bests: sessions.slice(-MAX_BESTS).map((kg) => Math.round(kg / fromDisplayWeight(1, input.unit))),
    });
  }

  // Exercises offered keep to equipment the person has used lately, the ones they know first: in place of
  // a stalled lift, and to add for a muscle that's short.
  const usedEquipment = new Set(input.candidates.filter((c) => c.recent).map((c) => c.equipment));
  const offer = (muscle: Muscle, timed: boolean) =>
    input.candidates
      .filter(
        (c) =>
          !planExercises.has(c.id) &&
          c.muscle === muscle &&
          (c.kind === 'duration') === timed &&
          usedEquipment.has(c.equipment),
      )
      .sort(
        (a, b) =>
          Number(b.recent) - Number(a.recent) ||
          Number(isCompound(b.name)) - Number(isCompound(a.name)) ||
          a.name.localeCompare(b.name),
      )
      .slice(0, OFFERED)
      .forEach(indexOf);
  for (const lift of stalled) offer(lift.muscle, lift.kind === 'duration');
  for (const m of offMuscles) if (m.done < low) offer(m.muscle, false);

  const trainedOn = (from: number) =>
    new Set(input.trainingDays.filter((d) => d >= from && d < addDays(from, 7)).map((d) => new Date(d).getDay()));
  const thisWeek = trainedOn(input.weekStart);
  const weekBefore = trainedOn(addDays(input.weekStart, -7));
  const missed = [...input.schedule.keys()].filter((d) => !thisWeek.has(d) && !weekBefore.has(d)).sort();

  const templateIds = sent.map((t) => t.id);
  const schedule = [...input.schedule]
    .filter(([, id]) => templateIds.includes(id))
    .map(([weekday, id]) => ({ weekday, template: templateIds.indexOf(id) }))
    .sort((a, b) => a.weekday - b.weekday);

  return {
    // With no templates there's nothing a change could touch.
    flagged: templates.length > 0 && (offMuscles.length > 0 || stalls.length > 0 || missed.length > 0),
    off: offMuscles.map((m) => m.muscle),
    workouts: input.workouts,
    sets: input.week.reduce((total, e) => total + e.sets, 0),
    request: { goal: input.goal, unit: input.unit, muscles, stalls, missed, templates, schedule, exercises },
    templateIds,
    exerciseIds,
  };
}
