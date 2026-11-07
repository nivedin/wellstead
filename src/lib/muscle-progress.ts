import type { Muscle, TrainingGoal } from '@/db/types';

import { muscleStates, rested, setsPerMuscle, weeklySets, type ExerciseWork, type LoggedExercise } from './recommend';

/** The muscles the body shows, in the order of their ids in `assets/body/body.bin`, from 1. */
export const bodyMuscles = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'quads',
  'hamstrings',
  'glutes',
  'adductors',
  'calves',
] as const satisfies Muscle[];

export type BodyMuscle = (typeof bodyMuscles)[number];

const backOfBody: BodyMuscle[] = ['back', 'triceps', 'hamstrings', 'glutes', 'calves'];

/** How far to turn the body so this muscle faces you. */
export const facingOf = (muscle: BodyMuscle) => (backOfBody.includes(muscle) ? Math.PI : 0);

/** `done` is the share of this week's target, past 1 once it's beaten. */
export type MuscleProgress = {
  muscle: BodyMuscle;
  sets: number;
  target: number;
  done: number;
  rested: boolean;
  hoursRested: number;
};

export function muscleProgress(log: LoggedExercise[], goal: TrainingGoal, now: number): MuscleProgress[] {
  const states = muscleStates(log, now);
  const target = weeklySets[goal];
  return bodyMuscles.map((muscle) => {
    const state = states.get(muscle);
    const sets = state?.weekSets ?? 0;
    return {
      muscle,
      sets,
      target,
      done: sets / target,
      rested: rested(state),
      hoursRested: state?.hoursRested ?? Infinity,
    };
  });
}

/** The share of the whole week's target. Beating one muscle's doesn't make up for another's. */
export function weekDone(progress: MuscleProgress[]): number {
  if (progress.length === 0) return 0;
  return progress.reduce((sum, p) => sum + Math.min(1, p.done), 0) / progress.length;
}

/** A muscle a workout trained, with its sets. A helper's count at half. */
export type WorkedMuscle = { muscle: BodyMuscle; sets: number };

/** Largest first. Cardio and full-body work train no one muscle, so they don't appear, nor do muscles with no sets. */
export function workedMuscles(work: ExerciseWork[]): WorkedMuscle[] {
  return setsPerMuscle(work)
    .filter(([, sets]) => sets > 0)
    .map(([muscle, sets]) => ({ muscle: muscle as BodyMuscle, sets }));
}

/** How far to turn the body so the side that did the most faces you. */
export function facingWorked(worked: WorkedMuscle[]): number {
  const sets = (side: number) => worked.reduce((sum, w) => sum + (facingOf(w.muscle) === side ? w.sets : 0), 0);
  return sets(Math.PI) > sets(0) ? Math.PI : 0;
}

/** `4.5` for a set shared with a helper. */
export const roundSets = (sets: number) => String(Math.round(sets * 10) / 10);

/** What one exercise trains, as the share of a set each muscle gets: 1, or a half for a helper. */
export function exerciseMuscles(name: string, muscle: Muscle): WorkedMuscle[] {
  return workedMuscles([{ name, muscle, sets: 1 }]);
}
