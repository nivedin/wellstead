import type { Exercise, Unit } from '@/db/types';

import { OLYMPIC_BAR, ownBar, usualJump } from './progression';
import { fromDisplayWeight, toDisplayWeight } from './units';

/** What a gym's rack holds, largest first. */
const PLATES: Record<Unit, number[]> = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 10, 5, 2.5],
};

type Lift = Pick<Exercise, 'name' | 'equipment'>;

/** A straight Olympic bar: the only one whose own weight is known. */
export const isOlympic = ({ name, equipment }: Lift) => equipment === 'barbell' && !ownBar(name);

/**
 * The plates on each side of the bar for `weight`, which is in `unit` as it's typed, largest
 * first. Null at the bar's weight or under it, for a weight the plates can't make, and for a bar
 * whose own weight isn't known.
 */
export function platesPerSide(exercise: Lift, weight: number | null, unit: Unit): number[] | null {
  if (weight == null || !isOlympic(exercise)) return null;
  let left = (weight - OLYMPIC_BAR[unit]) / 2;
  if (left <= 0) return null;
  const plates: number[] = [];
  for (const plate of PLATES[unit]) {
    while (left >= plate - 1e-6) {
      plates.push(plate);
      left -= plate;
    }
  }
  return Math.abs(left) < 1e-6 ? plates : null;
}

/** "Per side 2 × 25 · 10", or null when there's nothing to say. */
export function platesLine(exercise: Lift, weight: number | null, unit: Unit): string | null {
  const plates = platesPerSide(exercise, weight, unit);
  if (!plates) return null;
  const counted = [...new Set(plates)].map((plate) => {
    const count = plates.filter((p) => p === plate).length;
    return count > 1 ? `${count} × ${plate}` : String(plate);
  });
  return `Per side ${counted.join(' · ')}`;
}

const WARMUPS = [
  { share: 0.5, reps: 8 },
  { share: 0.7, reps: 5 },
  { share: 0.85, reps: 3 },
];

/**
 * The sets to warm up with before a working set at this weight: 50% × 8, 70% × 5 and 85% × 3,
 * each on a weight the equipment allows and never under the bar. One that would repeat another,
 * or reach the working weight, is left out. With no working weight known yet, it's the bar on its own.
 */
export function warmupSets(exercise: Lift, workingKg: number | null, unit: Unit): { weight_kg: number; reps: number }[] {
  if (!workingKg) return isOlympic(exercise) ? [{ weight_kg: fromDisplayWeight(OLYMPIC_BAR[unit], unit), reps: 10 }] : [];
  const working = toDisplayWeight(workingKg, unit);
  const step = usualJump(exercise.equipment, unit);
  const least = isOlympic(exercise) ? OLYMPIC_BAR[unit] : step;
  const sets: { weight_kg: number; reps: number }[] = [];
  let last = 0;
  for (const { share, reps } of WARMUPS) {
    const weight = Math.max(Math.round((working * share) / step) * step, least);
    if (weight <= last || weight >= working) continue;
    last = weight;
    sets.push({ weight_kg: fromDisplayWeight(weight, unit), reps });
  }
  return sets;
}
