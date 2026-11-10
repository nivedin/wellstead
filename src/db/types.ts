import type { SQLiteDatabase } from 'expo-sqlite';

export type Db = Pick<
  SQLiteDatabase,
  'execAsync' | 'runAsync' | 'getAllAsync' | 'getFirstAsync' | 'withTransactionAsync'
>;

export type Unit = 'kg' | 'lb';
export type ExerciseKind = 'weight_reps' | 'bodyweight_reps' | 'duration';
export type SetTag = 'normal' | 'warmup' | 'drop' | 'failure';

export const trainingGoals = ['muscle', 'strength', 'fitness'] as const;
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

type Row = {
  id: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
};

export type Exercise = Row & {
  name: string;
  kind: ExerciseKind;
  equipment: Equipment;
  muscle: Muscle;
  rest_seconds: number | null;
  is_custom: 0 | 1;
  /** The unit this exercise's weights are shown and typed in. Null follows the app's. */
  unit: Unit | null;
};

export type TemplateFolder = Row & {
  name: string;
  position: number;
};

export type Template = Row & {
  folder_id: string | null;
  name: string;
  notes: string;
  position: number;
};

export type TemplateExercise = Row & {
  template_id: string;
  exercise_id: string;
  position: number;
  superset_id: string | null;
  rest_seconds: number | null;
  notes: string;
};

export type TemplateSet = Row & {
  template_exercise_id: string;
  position: number;
  tag: SetTag;
  weight_kg: number | null;
  reps: number | null;
  seconds: number | null;
};

export type Workout = Row & {
  template_id: string | null;
  name: string;
  notes: string;
  started_at: number;
  ended_at: number | null;
  rest_ends_at: number | null;
  rest_seconds: number | null;
};

export type WorkoutExercise = Row & {
  workout_id: string;
  exercise_id: string;
  position: number;
  superset_id: string | null;
  rest_seconds: number | null;
  notes: string;
};

export type WorkoutSet = Row & {
  workout_exercise_id: string;
  position: number;
  tag: SetTag;
  /** For bodyweight exercises: added weight, negative when assisted. */
  weight_kg: number | null;
  reps: number | null;
  seconds: number | null;
  rpe: number | null;
  completed_at: number | null;
};

export type SetValues = Pick<WorkoutSet, 'weight_kg' | 'reps' | 'seconds'>;

export type Water = Row & {
  ml: number;
  logged_at: number;
};

export type BodyWeight = Row & {
  kg: number;
  logged_at: number;
};
