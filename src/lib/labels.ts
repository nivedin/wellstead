import type { Equipment, ExerciseKind, Muscle, TrainingGoal } from '@/db/types';

/** An exercise's name without its equipment: "Bench Press (Barbell)" is "Bench Press". */
export const withoutEquipment = (name: string) => name.replace(/ \(.*\)$/, '');

/** A list of names joined by ", ", each without its equipment, or null when there are none. */
export const namesWithoutEquipment = (names: string | null | undefined) =>
  names?.split(', ').map(withoutEquipment).join(', ') || null;

export const trainingGoalLabel: Record<TrainingGoal, string> = {
  muscle: 'Build Muscle',
  strength: 'Get Stronger',
  lean: 'Lose Fat',
  fitness: 'Stay Fit',
};

export const muscleLabel: Record<Muscle, string> = {
  chest: 'Chest',
  back: 'Back',
  shoulders: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  abs: 'Abs',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  glutes: 'Glutes',
  adductors: 'Adductors',
  calves: 'Calves',
  full_body: 'Full Body',
  cardio: 'Cardio',
};

export const equipmentLabel: Record<Equipment, string> = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  machine: 'Machine',
  cable: 'Cable',
  kettlebell: 'Kettlebell',
  bodyweight: 'Bodyweight',
  band: 'Band',
  other: 'Other',
};

export const kindLabel: Record<ExerciseKind, string> = {
  weight_reps: 'Weight & Reps',
  bodyweight_reps: 'Bodyweight',
  duration: 'Duration',
};
