import type { Muscle } from '@/db/types';

/** A set for a muscle that only assists counts as half (Pelland et al., 2024). */
const HELPER = 0.5;

/** Compound movements, read from the name so custom and imported exercises count too. */
const compounds: [RegExp, Muscle[]][] = [
  [/bench|chest press|floor press|push-?up|\bdips?\b/, ['chest', 'triceps', 'shoulders']],
  [/overhead press|shoulder press|military|arnold|push press/, ['shoulders', 'triceps']],
  // Not a straight-arm pulldown: the elbows never bend.
  [/^(?!.*(straight|stiff)[- ]arm).*(\brows?\b|pull-?ups?|chin-?ups?|pull-?downs?)/, ['back', 'biceps']],
  [/deadlift|rack pull|good morning/, ['back', 'hamstrings', 'glutes']],
  [/squat|leg press|lunge|step-?up/, ['quads', 'glutes']],
  [/hip thrust|glute bridge/, ['glutes', 'hamstrings']],
];

/** Big lifts, which suit heavy low reps. A name it doesn't recognise isn't one. */
export function isCompound(name: string): boolean {
  const lower = name.toLowerCase();
  return compounds.some(([pattern]) => pattern.test(lower));
}

/** How much one set of an exercise counts for each muscle. Cardio and full-body work count for none. */
export function muscleWork(name: string, muscle: Muscle): Partial<Record<Muscle, number>> {
  if (muscle === 'cardio' || muscle === 'full_body') return {};
  const work: Partial<Record<Muscle, number>> = { [muscle]: 1 };
  const lower = name.toLowerCase();
  for (const [pattern, muscles] of compounds) {
    if (!pattern.test(lower) || !muscles.includes(muscle)) continue;
    for (const helper of muscles) {
      if (helper !== muscle) work[helper] = HELPER;
    }
  }
  return work;
}
