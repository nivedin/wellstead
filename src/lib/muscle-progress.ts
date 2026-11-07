import type { Muscle, TrainingGoal } from '@/db/types';

import { muscleStates, rested, weeklySets, type LoggedExercise } from './recommend';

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
