import type { ExerciseKind, WorkoutSet } from '@/db/types';

type Set = Pick<WorkoutSet, 'tag' | 'weight_kg' | 'reps' | 'seconds'>;

export type Metric = 'e1rm' | 'heaviest' | 'volume' | 'most_reps' | 'total_reps' | 'longest' | 'total_time';

/** The measures offered for each kind of exercise; the first is the default. */
export const metricsFor: Record<ExerciseKind, Metric[]> = {
  weight_reps: ['e1rm', 'heaviest', 'volume'],
  bodyweight_reps: ['most_reps', 'total_reps'],
  duration: ['longest', 'total_time'],
};

export const metricTitles: Record<Metric, string> = {
  e1rm: 'Est. 1RM',
  heaviest: 'Heaviest Weight',
  volume: 'Volume',
  most_reps: 'Most Reps',
  total_reps: 'Total Reps',
  longest: 'Longest Hold',
  total_time: 'Total Time',
};

/** What a metric's value is measured in. */
export const metricUnits: Record<Metric, 'weight' | 'reps' | 'seconds'> = {
  e1rm: 'weight',
  heaviest: 'weight',
  volume: 'weight',
  most_reps: 'reps',
  total_reps: 'reps',
  longest: 'seconds',
  total_time: 'seconds',
};

/** Estimated one-rep max (Epley). A single rep is the weight itself. */
export function e1rm(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  return reps === 1 ? weightKg : weightKg * (1 + reps / 30);
}

const working = (sets: Set[]) => sets.filter((s) => s.tag !== 'warmup');
const max = (values: number[]) => (values.length > 0 ? Math.max(...values) : null);
const sum = (values: number[]) => (values.length > 0 ? values.reduce((a, b) => a + b, 0) : null);

/** One workout's value for a metric, from its working sets; null when nothing counts. */
export function sessionValue(sets: Set[], metric: Metric): number | null {
  const s = working(sets);
  const weight = (x: Set) => x.weight_kg ?? 0;
  const reps = (x: Set) => x.reps ?? 0;
  const seconds = (x: Set) => x.seconds ?? 0;
  const positive = (values: number[]) => values.filter((v) => v > 0);
  switch (metric) {
    case 'e1rm':
      return max(positive(s.map((x) => e1rm(weight(x), reps(x)))));
    case 'heaviest':
      return max(positive(s.map(weight)));
    case 'volume':
      return sum(positive(s.map((x) => Math.max(weight(x), 0) * reps(x))));
    case 'most_reps':
      return max(positive(s.map(reps)));
    case 'total_reps':
      return sum(positive(s.map(reps)));
    case 'longest':
      return max(positive(s.map(seconds)));
    case 'total_time':
      return sum(positive(s.map(seconds)));
  }
}

/** The set a workout's value for a metric comes from; null for one that's a sum of them all, or when nothing counts. */
export function topSet<S extends Set>(sets: S[], metric: Metric): S | null {
  const scores: Partial<Record<Metric, (set: S) => number>> = {
    e1rm: (x) => e1rm(x.weight_kg ?? 0, x.reps ?? 0),
    heaviest: (x) => x.weight_kg ?? 0,
    most_reps: (x) => x.reps ?? 0,
    longest: (x) => x.seconds ?? 0,
  };
  const score = scores[metric];
  if (!score) return null;
  return sets
    .filter((s) => s.tag !== 'warmup' && score(s) > 0)
    .reduce<S | null>((best, s) => (best && score(best) >= score(s) ? best : s), null);
}

export type Range = 'month' | 'half' | 'year';

export const rangeTitles: Record<Range, string> = { month: '1M', half: '6M', year: '1Y' };

const rangeDays: Record<Range, number> = { month: 28, half: 182, year: 364 };

/**
 * The window of a range, `offset` periods back from the one ending today.
 * Windows are whole days: `start` is inclusive, `end` exclusive.
 */
export function rangeBounds(range: Range, offset: number, now: number): { start: number; end: number } {
  // By the calendar, not in 24-hour steps, so a window still starts at midnight across a clock change.
  const today = new Date(now);
  const day = (back: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1 - back).getTime();
  return { start: day((offset + 1) * rangeDays[range]), end: day(offset * rangeDays[range]) };
}

export type Session = { workout_id: string; workout_name: string; at: number; sets: Set[] };
export type Point = { workout_id: string; at: number; value: number };

/** One point per workout in the window, oldest first. */
export function points(sessions: Session[], metric: Metric, bounds: { start: number; end: number }): Point[] {
  return sessions
    .filter((s) => s.at >= bounds.start && s.at < bounds.end)
    .map((s) => ({ workout_id: s.workout_id, at: s.at, value: sessionValue(s.sets, metric) }))
    .filter((p): p is Point => p.value != null)
    .sort((a, b) => a.at - b.at);
}

/** The best value in a window, and how it compares with the window before: 0.02 is 2% better. */
export function summarize(current: Point[], previous: Point[]): { best: number | null; change: number | null } {
  const best = max(current.map((p) => p.value));
  const before = max(previous.map((p) => p.value));
  return { best, change: best != null && before != null && before > 0 ? (best - before) / before : null };
}

/** How a single set ranks against others of the same exercise; 0 when it can't count. */
export function setScore(set: Set, kind: ExerciseKind): number {
  if (set.tag === 'warmup') return 0;
  if (kind === 'weight_reps') return e1rm(set.weight_kg ?? 0, set.reps ?? 0);
  // Bodyweight: reps first, added weight breaks ties.
  if (kind === 'bodyweight_reps') return (set.reps ?? 0) * 10_000 + (set.weight_kg ?? 0);
  return set.seconds ?? 0;
}

export type SetRecord<S extends Set = Set> = { set: S; workout_id: string; workout_name: string; at: number };

/** The best `count` sets ever. On a tie the earlier set ranks first: it got there first. */
export function topSets<S extends Set>(
  sessions: (Omit<Session, 'sets'> & { sets: S[] })[],
  kind: ExerciseKind,
  count = 3,
): SetRecord<S>[] {
  const records: SetRecord<S>[] = [];
  for (const s of sessions) {
    let best: S | null = null;
    for (const set of s.sets) {
      if (set.tag === 'warmup' || setScore(set, kind) <= 0) continue;
      if (!best || setScore(set, kind) > setScore(best, kind)) best = set;
    }
    if (best) records.push({ set: best, workout_id: s.workout_id, workout_name: s.workout_name, at: s.at });
  }
  return records.sort((a, b) => setScore(b.set, kind) - setScore(a.set, kind) || a.at - b.at).slice(0, count);
}

/**
 * The id of the set in the current workout that sets a new record, if any: the best completed
 * set, when it beats every set from earlier workouts. A first-ever workout sets no record.
 */
export function recordSetId<S extends Set & { id: string; completed_at: number | null }>(
  sets: S[],
  earlierBest: number | null,
  kind: ExerciseKind,
): string | null {
  if (earlierBest == null || earlierBest <= 0) return null;
  let best: S | null = null;
  for (const s of sets) {
    if (s.completed_at == null) continue;
    if (!best || setScore(s, kind) > setScore(best, kind)) best = s;
  }
  return best && setScore(best, kind) > earlierBest ? best.id : null;
}
