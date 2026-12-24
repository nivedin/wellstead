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

/** The streak in one big number and the next step: "6 weeks" and "1 workout to 7", or "4 workouts" and "to your first plate". */
export function streakHeadline(streak: Streak): { number: number; unit: string; line: string } {
  const { weeks, paused, complete, done, target } = streak;
  const left = target - done;
  const workouts = left === 1 ? 'workout' : 'workouts';
  if (weeks === 0) return { number: left, unit: workouts, line: 'to your first plate' };
  const unit = weeks === 1 ? 'week' : 'weeks';
  if (!complete) return { number: weeks, unit, line: `${paused ? 'Paused · ' : ''}${left} ${workouts} to ${weeks + 1}` };
  const toSteel = STEEL_EVERY - (weeks % STEEL_EVERY);
  const line = toSteel === STEEL_EVERY ? 'Steel plate earned' : `${toSteel} more to your next steel plate`;
  return { number: weeks, unit, line };
}

/** A week's workouts: "3 of 4" and "workouts", or just "5" once there are more than it asked for. */
export function weekDone(done: number, target: number): { count: string; unit: string } {
  const of = target > 1 && done <= target;
  return { count: of ? `${done} of ${target}` : String(done), unit: !of && done === 1 ? 'workout' : 'workouts' };
}

/** The streak as plates on a bar: whole ones for its weeks, and this week's in parts until it's finished. */
export function barLoad({ weeks, paused, complete, done, target }: Streak) {
  return complete ? { weeks, parts: 0, done: 0, paused } : { weeks, parts: target, done, paused };
}

export type WeekRow = { day: number; name: string; done: boolean };

/**
 * The week's workouts and what's still planned, by day. A workout stands in for the plan of its own
 * day, or else for the same template on another, so one done a day late isn't also shown as missed.
 * Once the week is `complete`, a day gone by without its workout is left out: nothing is owed.
 */
export function weekRows(
  workouts: { at: number; name: string; template_id: string | null }[],
  planned: { day: number; template_id: string; name: string }[],
  today: number,
  complete: boolean,
): WeekRow[] {
  const open = [...planned];
  const take = (match: (plan: (typeof planned)[number]) => boolean) => {
    const at = open.findIndex(match);
    if (at >= 0) open.splice(at, 1);
    return at >= 0;
  };
  const moved = workouts.filter((w) => !take((plan) => plan.day === startOfDay(w.at)));
  for (const w of moved) take((plan) => plan.template_id === w.template_id);
  return [
    ...workouts.map((w) => ({ day: startOfDay(w.at), name: w.name, done: true })),
    ...open.filter((plan) => !complete || plan.day >= today).map(({ day, name }) => ({ day, name, done: false })),
  ].sort((a, b) => a.day - b.day || Number(b.done) - Number(a.done));
}
