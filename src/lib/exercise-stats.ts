import type { ExerciseKind, Unit, WorkoutSet } from '@/db/types';

import { e1rm, setScore } from './progress';
import { repsWord } from './set-format';
import { formatDuration, formatWeight } from './units';

type LoggedSet = Pick<WorkoutSet, 'tag' | 'weight_kg' | 'reps' | 'seconds'>;

/** One workout's sets of the exercise, done at `at`. */
export type StatSession = { workout_id: string; workout_name: string; at: number; sets: LoggedSet[] };

const DAY = 86_400_000;
/** A best set this many days back or fewer is New. */
export const NEW_DAYS = 7;

const working = (sets: LoggedSet[]) => sets.filter((s) => s.tag !== 'warmup');
const oldestFirst = (sessions: StatSession[]) => [...sessions].sort((a, b) => a.at - b.at);

export type BestKey =
  | 'e1rm'
  | 'heaviest'
  | 'biggest_set'
  | 'volume'
  | 'most_reps'
  | 'total_reps'
  | 'added'
  | 'longest'
  | 'total_time';

export const bestTitles: Record<BestKey, string> = {
  e1rm: 'Est. 1RM',
  heaviest: 'Heaviest',
  biggest_set: 'Biggest Set',
  volume: 'Most Volume',
  most_reps: 'Most Reps',
  total_reps: 'Total Reps',
  added: 'Most Added',
  longest: 'Longest Hold',
  total_time: 'Most Time',
};

/** What a best is measured in: a weight, a set of weight × reps, reps, or seconds. */
export const bestUnits: Record<BestKey, 'weight' | 'set' | 'reps' | 'seconds'> = {
  e1rm: 'weight',
  heaviest: 'weight',
  biggest_set: 'set',
  volume: 'weight',
  most_reps: 'reps',
  total_reps: 'reps',
  added: 'weight',
  longest: 'seconds',
  total_time: 'seconds',
};

const bestsFor: Record<ExerciseKind, BestKey[]> = {
  weight_reps: ['e1rm', 'heaviest', 'biggest_set', 'volume'],
  bodyweight_reps: ['most_reps', 'total_reps', 'added'],
  duration: ['longest', 'total_time'],
};

/** A session's value for one best, with the set it came from where there is one. */
function sessionBest(sets: LoggedSet[], key: BestKey): { value: number; set?: LoggedSet } | null {
  const s = working(sets);
  const top = (score: (x: LoggedSet) => number) => {
    let best: LoggedSet | null = null;
    for (const x of s) if (score(x) > 0 && (!best || score(x) > score(best))) best = x;
    return best ? { value: score(best), set: best } : null;
  };
  const total = (value: (x: LoggedSet) => number) => {
    const sum = s.reduce((a, x) => a + Math.max(value(x), 0), 0);
    return sum > 0 ? { value: sum } : null;
  };
  const w = (x: LoggedSet) => x.weight_kg ?? 0;
  const r = (x: LoggedSet) => x.reps ?? 0;
  switch (key) {
    case 'e1rm':
      return top((x) => e1rm(w(x), r(x)));
    case 'heaviest':
      return top((x) => (r(x) > 0 ? w(x) : 0));
    case 'biggest_set':
      return top((x) => w(x) * r(x));
    case 'volume':
      return total((x) => w(x) * r(x));
    case 'most_reps':
      return top(r);
    case 'total_reps':
      return total(r);
    case 'added':
      return top((x) => (r(x) > 0 ? w(x) : 0));
    case 'longest':
      return top((x) => x.seconds ?? 0);
    case 'total_time':
      return total((x) => x.seconds ?? 0);
  }
}

export type Best = {
  key: BestKey;
  value: number;
  /** The set it came from, for a best that is one set. */
  set?: LoggedSet;
  at: number;
  workout_id: string;
  /** Set within `NEW_DAYS`, beating every session before it. Never on a first time. */
  isNew: boolean;
};

/**
 * The exercise's bests of all time, in the order they show. On a tie the earlier session holds it:
 * it got there first. A best nothing has scored on is left out.
 */
export function exerciseBests(sessions: StatSession[], kind: ExerciseKind, now: number): Best[] {
  const ordered = oldestFirst(sessions);
  return bestsFor[kind].flatMap((key) => {
    let best: Best | null = null;
    let scored = 0;
    for (const session of ordered) {
      const value = sessionBest(session.sets, key);
      if (!value) continue;
      if (!best || value.value > best.value) {
        best = { key, ...value, at: session.at, workout_id: session.workout_id, isNew: scored > 0 };
      }
      scored++;
    }
    if (!best) return [];
    return [{ ...best, isNew: best.isNew && best.at >= now - NEW_DAYS * DAY }];
  });
}

export const repCounts = [1, 3, 5, 8, 10, 12] as const;

export type RepRecord = { reps: number; weight_kg: number; at: number; workout_id: string; isNew: boolean };

/**
 * The heaviest weight lifted for each of `repCounts` reps or more, earliest on a tie. New when set
 * within `NEW_DAYS` and heavier than any set of as many reps before it.
 */
export function repRecords(sessions: StatSession[], now: number): RepRecord[] {
  const ordered = oldestFirst(sessions);
  return repCounts.flatMap((reps) => {
    let best: RepRecord | null = null;
    for (const session of ordered) {
      const heaviest = Math.max(
        0,
        ...working(session.sets)
          .filter((s) => (s.reps ?? 0) >= reps)
          .map((s) => s.weight_kg ?? 0),
      );
      if (heaviest <= 0) continue;
      if (!best || heaviest > best.weight_kg) {
        best = { reps, weight_kg: heaviest, at: session.at, workout_id: session.workout_id, isNew: best != null };
      }
    }
    if (!best) return [];
    return [{ ...best, isNew: best.isNew && best.at >= now - NEW_DAYS * DAY }];
  });
}

export type BodyWeightRatio = {
  ratio: number;
  e1rm: number;
  bodyWeight: number;
  /** The ratio in the first month the exercise was done, when that month is over. */
  first: { ratio: number; at: number } | null;
};

/**
 * The best estimated 1RM ever against the latest body weight. The first month's best is set against
 * the weigh-in nearest it. Null without a weigh-in or a weighted set.
 */
export function bodyWeightRatio(
  sessions: StatSession[],
  weighIns: { kg: number; logged_at: number }[],
  now: number,
): BodyWeightRatio | null {
  if (weighIns.length === 0) return null;
  const latest = weighIns.reduce((a, b) => (b.logged_at > a.logged_at ? b : a));
  const scored = oldestFirst(sessions)
    .map((s) => ({ at: s.at, e1rm: sessionBest(s.sets, 'e1rm')?.value ?? 0 }))
    .filter((s) => s.e1rm > 0);
  if (scored.length === 0 || latest.kg <= 0) return null;
  const best = Math.max(...scored.map((s) => s.e1rm));

  const month = (at: number) => {
    const d = new Date(at);
    return d.getFullYear() * 12 + d.getMonth();
  };
  const firstMonth = month(scored[0].at);
  let first: BodyWeightRatio['first'] = null;
  if (firstMonth < month(now)) {
    const inMonth = scored.filter((s) => month(s.at) === firstMonth);
    const top = inMonth.reduce((a, b) => (b.e1rm > a.e1rm ? b : a));
    const near = weighIns.reduce((a, b) => (Math.abs(b.logged_at - top.at) < Math.abs(a.logged_at - top.at) ? b : a));
    if (near.kg > 0) first = { ratio: top.e1rm / near.kg, at: top.at };
  }
  return { ratio: best / latest.kg, e1rm: best, bodyWeight: latest.kg, first };
}

/** The workouts whose best set beat every set of the exercise before them. Never the first. */
export function recordSessions(sessions: StatSession[], kind: ExerciseKind): Set<string> {
  const records = new Set<string>();
  let before = 0;
  for (const session of oldestFirst(sessions)) {
    const best = Math.max(0, ...session.sets.map((s) => setScore(s, kind)));
    if (before > 0 && best > before) records.add(session.workout_id);
    before = Math.max(before, best);
  }
  return records;
}

export type AllTime = { sessions: number; sets: number; reps: number; volume: number; seconds: number; first: number; perWeek: number };

/** Totals of every working set, and how often the exercise is done: sessions a week since the first. */
export function allTime(sessions: StatSession[], now: number): AllTime | null {
  if (sessions.length === 0) return null;
  const sets = sessions.flatMap((s) => working(s.sets));
  const first = Math.min(...sessions.map((s) => s.at));
  const weeks = Math.max(1, (now - first) / (7 * DAY));
  return {
    sessions: sessions.length,
    sets: sets.length,
    reps: sets.reduce((a, s) => a + (s.reps ?? 0), 0),
    volume: sets.reduce((a, s) => a + Math.max(s.weight_kg ?? 0, 0) * (s.reps ?? 0), 0),
    seconds: sets.reduce((a, s) => a + (s.seconds ?? 0), 0),
    first,
    perWeek: sessions.length / weeks,
  };
}

/** Sets in a row with one weight: what's said before its unit, the unit, and the reps after it. */
export type SetRun = { before: string; unit: string; after: string };

/** A session's working sets, a weight said once for the sets in a row that share it. */
export function setRuns(sets: LoggedSet[], kind: ExerciseKind, unit: Unit): SetRun[] {
  // A session of warm-ups only still says what was done.
  const s = working(sets).length > 0 ? working(sets) : sets;
  if (kind === 'duration') return [{ before: s.map((x) => formatDuration(x.seconds ?? 0)).join(', '), unit: '', after: '' }];
  const runs: { weight: number; reps: number[] }[] = [];
  for (const x of s) {
    const weight = x.weight_kg ?? 0;
    const last = runs.at(-1);
    if (last && last.weight === weight) last.reps.push(x.reps ?? 0);
    else runs.push({ weight, reps: [x.reps ?? 0] });
  }
  return runs.map(({ weight, reps }) => {
    const done = reps.join(', ');
    if (weight === 0 && kind === 'bodyweight_reps')
      return { before: done, unit: repsWord(reps.length === 1 ? reps[0] : null), after: '' };
    const sign = kind === 'bodyweight_reps' ? (weight > 0 ? '+' : '−') : weight < 0 ? '−' : '';
    return { before: sign + formatWeight(Math.abs(weight), unit), unit: `${unit} ×`, after: done };
  });
}

/** The same in a line: "77.5 kg × 8, 8, 7", "82.5 kg × 6, 5 · 80 kg × 6", "12, 10, 8 reps", "+10 kg × 8", "1:30, 1:15". */
export const setsLine = (sets: LoggedSet[], kind: ExerciseKind, unit: Unit): string =>
  setRuns(sets, kind, unit)
    .map((run) => [run.before, run.unit, run.after].filter(Boolean).join(' '))
    .join(' · ');
