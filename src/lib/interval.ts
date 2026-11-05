export type IntervalPlan = { work: number; rest: number; rounds: number };
export type IntervalPhase = 'work' | 'rest' | 'done';

/** Seconds from start to finish. There's no rest after the last round. */
export const intervalLength = ({ work, rest, rounds }: IntervalPlan) => rounds * work + (rounds - 1) * rest;

/** Where a timer stands `elapsedMs` after it started. `length` and `remaining` are the phase's, in seconds. */
export function intervalAt(plan: IntervalPlan, elapsedMs: number) {
  const { work, rest, rounds } = plan;
  const elapsed = elapsedMs / 1000;
  if (elapsed >= intervalLength(plan)) return { phase: 'done' as const, round: rounds, length: 0, remaining: 0 };
  const cycle = work + rest;
  const round = Math.floor(elapsed / cycle) + 1;
  const into = elapsed - (round - 1) * cycle;
  return into < work
    ? { phase: 'work' as const, round, length: work, remaining: work - into }
    : { phase: 'rest' as const, round, length: rest, remaining: cycle - into };
}

/** Each change of phase after the start, `at` seconds in. */
export function intervalChanges({ work, rest, rounds }: IntervalPlan) {
  const changes: { at: number; phase: IntervalPhase; round: number }[] = [];
  for (let round = 1; round <= rounds; round++) {
    const end = round * work + (round - 1) * rest;
    if (round === rounds) changes.push({ at: end, phase: 'done', round });
    else {
      if (rest > 0) changes.push({ at: end, phase: 'rest', round });
      changes.push({ at: end + rest, phase: 'work', round: round + 1 });
    }
  }
  return changes;
}
