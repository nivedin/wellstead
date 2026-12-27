import type { ExerciseKind, SetTag, SetValues, Unit } from '@/db/types';

import { exerciseTimes } from './exercise-time';
import { setRuns } from './exercise-stats';
import type { HeartSample } from './heart';

type DoneSet = SetValues & { id: string; tag: SetTag; completed_at: number | null; deleted_at: number | null };
type DoneWorkout<S extends DoneSet> = {
  started_at: number;
  ended_at: number | null;
  exercises: { id: string; superset_id: string | null; sets: S[] }[];
};

/** A set where it fell in its workout. */
export type Bead = {
  /** Its exercise, as the workout has them, and which of that one's sets it is. */
  exercise: number;
  set: number;
  at: number;
  /** A superset's exercises were done in turn, so each has a line of its own under the one before. */
  line: number;
  warmup: boolean;
  record: boolean;
};
/** A superset has no more lines than this: its exercises after these share the last. */
const LINES = 3;

/**
 * A finished workout's sets in the order they were done. There are none when they weren't checked as they were done:
 * an import's all have one time, and so has a set added afterwards.
 */
export function beadsOf<S extends DoneSet>(workout: DoneWorkout<S>, records: ReadonlySet<string>): Bead[] {
  const times = exerciseTimes(workout);
  const inSuperset = new Map<string, number>();
  return workout.exercises
    .flatMap(({ id, superset_id, sets }, exercise) => {
      const before = superset_id ? (inSuperset.get(superset_id) ?? 0) : 0;
      if (superset_id) inSuperset.set(superset_id, before + 1);
      if (!times.has(id)) return [];
      return sets.flatMap((s, set): Bead[] => {
        const at = s.completed_at;
        if (at === null || s.deleted_at !== null || at >= (workout.ended_at ?? Infinity)) return [];
        return [
          {
            exercise,
            set,
            at: Math.max(at, workout.started_at),
            line: Math.min(before, LINES - 1),
            warmup: s.tag === 'warmup',
            record: records.has(s.id),
          },
        ];
      });
    })
    .sort((a, b) => a.at - b.at);
}

/** What was going on at a moment of a workout: the set nearest it, and the heart then, where it's known. */
export type Moment = { at: number; bead: number | null; bpm: number | null };
/** A reading further than this from a moment says nothing about it. */
const NEAR = 60_000;

/** `count` moments, evenly from the workout's start to its end. */
export function momentsOf(from: number, to: number, count: number, beads: Bead[], heart: HeartSample[]): Moment[] {
  const nearest = <T>(all: T[], atOf: (one: T) => number) => {
    let i = 0;
    return (at: number) => {
      while (i < all.length - 1 && Math.abs(atOf(all[i + 1]) - at) <= Math.abs(atOf(all[i]) - at)) i++;
      return all.length === 0 ? null : i;
    };
  };
  const bead = nearest(beads, (b) => b.at);
  const reading = nearest(heart, ([at]) => at);
  return Array.from({ length: count }, (_, i) => {
    const at = from + ((to - from) * i) / Math.max(1, count - 1);
    const r = reading(at);
    return { at, bead: bead(at), bpm: r === null || Math.abs(heart[r][0] - at) > NEAR ? null : heart[r][1] };
  });
}

/** The moment a finger or a voice lands on for a set. */
export const momentOf = (bead: Bead, from: number, to: number, count: number): number =>
  Math.min(count - 1, Math.max(0, Math.round(((bead.at - from) / Math.max(1, to - from)) * (count - 1))));

/** What's read: a moment, and the set nearest it. Two sets can be nearest the same one, so it says which. */
export type Read = { moment: number; bead: number | null };

/** The set `by` further on from the one that's read, or the first or last from none: null past the ends. */
export function stepped(read: Read | null, by: number, beads: Bead[], from: number, to: number, count: number) {
  const next = read === null || read.bead === null ? (by > 0 ? 0 : beads.length - 1) : read.bead + by;
  return beads[next] ? { moment: momentOf(beads[next], from, to, count), bead: next } : null;
}

/** A set as the one large number says it, and what follows that: "82.5" and "kg × 8", "12" and "reps", "1:30". */
export function readSet(set: SetValues, kind: ExerciseKind, unit: Unit): { figure: string; unit: string } {
  const [{ before, unit: its, after }] = setRuns([{ ...set, tag: 'normal' }], kind, unit);
  return { figure: before, unit: [its, after].filter(Boolean).join(' ') };
}
