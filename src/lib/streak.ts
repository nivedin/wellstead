import { addDays, startOfDay, startOfWeek } from './days';

/** One missed week pauses a streak; this many in a row end it. */
const MISSES_TO_END = 2;
/** Every this many weeks, the plate added is steel. */
export const STEEL_EVERY = 4;
/** Weeks in a row that earn a plate to keep. Past a year, each further year earns one. */
const plateWeeks = [4, 12, 26, 52];

/** A weekday planned to train from one time until another, or still: 0 is Sunday. */
export type PlanSpan = { weekday: number; from: number; to: number | null };

export type StreakWeek = {
  /** Local midnight on its Monday. */
  start: number;
  /** Workouts done. */
  done: number;
  /** Workouts that finish it. */
  target: number;
};

export type Streak = {
  /** Weeks finished in a row, this one included once it is. */
  weeks: number;
  /** The most there have been in a row. */
  best: number;
  /** Last week was missed, and this one isn't finished yet. */
  paused: boolean;
  /** This week so far. */
  done: number;
  target: number;
  /** This week has all its workouts. */
  complete: boolean;
};

const plannedAt = (spans: PlanSpan[], weekday: number, at: number) =>
  spans.some((span) => span.weekday === weekday && span.from <= at && (span.to === null || span.to > at));

/**
 * How many workouts finish the week beginning `start`. Each day counts if the plan had it at that
 * day's end, so a plan made on Wednesday asks nothing of Monday, and changing it later never
 * changes a week gone by. Never more than the plan held at the week's end, so a missed day moved to
 * Sunday isn't asked for twice. Without a plan, one workout finishes a week.
 */
export function weekTarget(start: number, spans: PlanSpan[], now: number): number {
  const atEnd = Math.min(addDays(start, 7) - 1, now);
  let byDay = 0;
  let inPlan = 0;
  for (let i = 0; i < 7; i++) {
    const weekday = new Date(addDays(start, i)).getDay();
    if (plannedAt(spans, weekday, Math.min(addDays(start, i + 1) - 1, now))) byDay++;
    if (plannedAt(spans, weekday, atEnd)) inPlan++;
  }
  return Math.max(1, Math.min(byDay, inPlan));
}

/** Every week from the first workout's to this one, oldest first: always at least this one. */
export function streakWeeks(workouts: number[], spans: PlanSpan[], now: number): StreakWeek[] {
  const thisWeek = startOfWeek(startOfDay(now));
  const done = new Map<number, number>();
  let first = thisWeek;
  for (const at of workouts) {
    const start = startOfWeek(startOfDay(at));
    // A workout dated ahead, as by a phone whose clock was wrong, belongs to no week yet.
    if (start > thisWeek) continue;
    done.set(start, (done.get(start) ?? 0) + 1);
    if (start < first) first = start;
  }
  const weeks: StreakWeek[] = [];
  for (let start = first; start <= thisWeek; start = addDays(start, 7)) {
    weeks.push({ start, done: done.get(start) ?? 0, target: weekTarget(start, spans, now) });
  }
  return weeks;
}

/** The streak as it stands in the last of `weeks`, which is still under way. */
export function streakOf(weeks: StreakWeek[]): Streak {
  let count = 0;
  let best = 0;
  let missed = 0;
  weeks.forEach((week, i) => {
    if (week.done >= week.target) {
      count++;
      missed = 0;
      best = Math.max(best, count);
    } else if (i < weeks.length - 1 && ++missed >= MISSES_TO_END) {
      // The week under way hasn't been missed, however little of it is left.
      count = 0;
    }
  });
  const { done, target } = weeks[weeks.length - 1];
  const complete = done >= target;
  return { weeks: count, best, paused: count > 0 && missed > 0 && !complete, done, target, complete };
}

export type MilestonePlate = { weeks: number; earned: boolean; toGo: number };

/**
 * The plates earned to keep, and the ones ahead. One earned stays earned when a streak ends; one
 * ahead counts down from the streak as it is now.
 */
export function milestonePlates(streak: Pick<Streak, 'weeks' | 'best'>): MilestonePlate[] {
  const all = [...plateWeeks];
  const year = plateWeeks[plateWeeks.length - 1];
  while (all[all.length - 1] <= streak.best) all.push(all[all.length - 1] + year);
  return all.map((weeks) => ({ weeks, earned: streak.best >= weeks, toGo: Math.max(0, weeks - streak.weeks) }));
}

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** What the next step is: "1 workout to 7", "Paused · 4 workouts to 7", "2 more to your next steel plate". */
export function streakLine(streak: Streak): string {
  const { weeks, paused, complete, done, target } = streak;
  if (complete) {
    const toSteel = STEEL_EVERY - (weeks % STEEL_EVERY);
    return toSteel === STEEL_EVERY ? 'Steel plate earned' : `${toSteel} more to your next steel plate`;
  }
  const left = count(target - done, 'workout');
  if (weeks === 0) return `${left} to your first plate`;
  return `${paused ? 'Paused · ' : ''}${left} to ${weeks + 1}`;
}

/** "1 week", "6 weeks". */
export const weeksLabel = (weeks: number) => count(weeks, 'week');
