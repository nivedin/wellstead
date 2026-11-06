import type { Equipment, ExerciseKind, Muscle, TrainingGoal } from '@/db/types';

export const trainingGoalLabel: Record<TrainingGoal, string> = {
  muscle: 'Build Muscle',
  strength: 'Get Stronger',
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
