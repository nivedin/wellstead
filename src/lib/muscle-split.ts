import type { Muscle, SetTag } from '@/db/types';

/**
 * Each muscle's share of a workout's working sets, largest first. An exercise counts toward its
 * main muscle; warm-ups don't count.
 */
export function muscleSplit(
  exercises: { exercise: { muscle: Muscle }; sets: { tag: SetTag }[] }[],
): { muscle: Muscle; share: number }[] {
  const counts = new Map<Muscle, number>();
  let total = 0;
  for (const { exercise, sets } of exercises) {
    const working = sets.filter((s) => s.tag !== 'warmup').length;
    if (working === 0) continue;
    counts.set(exercise.muscle, (counts.get(exercise.muscle) ?? 0) + working);
    total += working;
  }
  return [...counts].map(([muscle, count]) => ({ muscle, share: count / total })).sort((a, b) => b.share - a.share);
}
