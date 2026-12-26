/** The app's fixed lists and the words for them. No imports, so the server can share it. */

export type Unit = 'kg' | 'lb';
export type ExerciseKind = 'weight_reps' | 'bodyweight_reps' | 'duration';
export type SetTag = 'normal' | 'warmup' | 'drop' | 'failure';

export const trainingGoals = ['muscle', 'strength', 'lean', 'fitness'] as const;
export type TrainingGoal = (typeof trainingGoals)[number];

export const equipments = [
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'kettlebell',
  'bodyweight',
  'band',
  'other',
] as const;
export type Equipment = (typeof equipments)[number];

export const muscles = [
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
  'full_body',
  'cardio',
] as const;
export type Muscle = (typeof muscles)[number];
