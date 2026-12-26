import type { TrainingGoal } from '@/db/enums';

/** Grams a day for each kilogram, by what they train for: Morton et al. (2017) and the ISSN's position stand (Jäger et al., 2017). */
export const proteinRate: Record<TrainingGoal, number> = { muscle: 1.8, strength: 1.8, lean: 2, fitness: 1.4 };

/** The goals on offer, and how much one entry can be. */
export const PROTEIN_GOAL = { least: 40, most: 300, step: 5 };
export const PROTEIN_ENTRY = { least: 5, most: 120, step: 5, usual: 30 };

export type ProteinSum = {
  rate: number;
  /** The weight past which only a part counts, in kg: null without a height to know it by. */
  over: number | null;
  /** The kilograms counted. */
  counted: number;
  grams: number;
};

/**
 * A day's protein, from the goal, the weight and the height. Of what's over a BMI of 25 a quarter counts: more fat
 * doesn't need as much more protein, and the studies' rates are for people of a usual weight.
 */
export function proteinSum(goal: TrainingGoal, kg: number, cm: number | null): ProteinSum {
  const rate = proteinRate[goal];
  const top = cm === null ? null : 25 * (cm / 100) ** 2;
  const over = top !== null && kg > top + 0.5 ? top : null;
  const counted = over === null ? kg : over + 0.25 * (kg - over);
  const { least, most, step } = PROTEIN_GOAL;
  return { rate, over, counted, grams: Math.min(most, Math.max(least, Math.round((rate * counted) / step) * step)) };
}
