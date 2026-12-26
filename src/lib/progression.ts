import type { Equipment, Exercise, ExerciseKind, SetTag, TrainingGoal, Unit } from '@/db/types';

import { addDays } from './days';
import { isCompound } from './muscle-work';
import { setScore } from './progress';
import { fromDisplayWeight, toDisplayWeight } from './units';

const DAY = 86_400_000;

const repRanges: Record<TrainingGoal, [low: number, high: number]> = {
  muscle: [8, 12],
  strength: [3, 6],
  lean: [8, 12],
  fitness: [10, 15],
};

/** Reps lost across the sets, as a share, that show the last set was already a grind. */
const FADE = 0.25;
const HARD_RPE = 9.5;
const EASY_RPE = 7;
/** Smallest increase, as a share, so a heavy lift moves more than one small plate. */
const LOAD_STEP = 0.025;
const BACK_OFF = 0.9;
/** How far best performance falls over three sessions before backing off. */
const SLIPPING = 0.97;
const LONG_GAP = 28 * DAY;
/** More than this many days without training is a break, which the next workout eases back from. */
const BREAK_DAYS = 7;
const SECONDS_STEP = 5;

export type PastSet = {
  weight_kg: number | null;
  reps: number | null;
  seconds: number | null;
  rpe: number | null;
  tag: SetTag;
};
/** A finished workout's sets for one exercise. */
export type PastSession = { at: number; sets: PastSet[] };
export type Target = { weight_kg: number | null; reps: number | null; seconds: number | null };
/** A target, and what changed from last time. */
export type Suggestion = Target & { why: string };

const working = (sets: PastSet[], kind: ExerciseKind) =>
  sets.filter((s) => s.tag !== 'warmup' && s.tag !== 'drop' && (kind === 'duration' ? s.seconds != null : s.reps != null));

/** How each kind of equipment really moves: its usual jump, then the jumps history may show instead, largest first. */
const jumps: Record<Unit, Partial<Record<Equipment, { usual: number; steps: number[] }>>> = {
  kg: {
    barbell: { usual: 2.5, steps: [5, 2.5, 1.25] },
    dumbbell: { usual: 2.5, steps: [5, 2.5, 2, 1] },
    machine: { usual: 5, steps: [5, 2.5, 1.25] },
    cable: { usual: 5, steps: [5, 2.5, 1.25] },
    kettlebell: { usual: 4, steps: [4, 2] },
  },
  lb: {
    barbell: { usual: 5, steps: [10, 5, 2.5] },
    dumbbell: { usual: 5, steps: [5, 2.5] },
    machine: { usual: 10, steps: [10, 5, 2.5] },
    cable: { usual: 10, steps: [10, 5, 2.5] },
    kettlebell: { usual: 5, steps: [5] },
  },
};
const otherJumps: Record<Unit, { usual: number; steps: number[] }> = {
  kg: { usual: 2.5, steps: [5, 2.5, 1.25] },
  lb: { usual: 5, steps: [10, 5, 2.5] },
};

/** The usual jump for this equipment, for stepping a weight up or down by hand. */
export function usualJump(equipment: Equipment, unit: Unit): number {
  return (jumps[unit][equipment] ?? otherJumps[unit]).usual;
}

/** The jump this exercise moves in, narrowed by its weights once there are enough to tell. */
function loadStep(equipment: Equipment, weights: number[], unit: Unit): number {
  const { usual, steps } = jumps[unit][equipment] ?? otherJumps[unit];
  const seen = [...new Set(weights.map((kg) => toDisplayWeight(kg, unit)))];
  if (seen.length < 3) return usual;
  return steps.find((step) => seen.every((w) => Number.isInteger(w / step))) ?? usual;
}

export const OLYMPIC_BAR: Record<Unit, number> = { kg: 20, lb: 45 };
const LIGHTER_BAR = /\bez\b|trap bar|hex bar|smith/i;

/** An EZ, trap, hex or Smith bar: one whose own weight isn't the Olympic bar's. */
export const ownBar = (name: string) => LIGHTER_BAR.test(name);

/** The lightest load that's practical: an empty bar, or one jump. Lifting less before lowers it. */
function lightest({ name, equipment }: Pick<Exercise, 'name' | 'equipment'>, seen: number[], step: number, unit: Unit) {
  if (equipment !== 'barbell' || ownBar(name)) return step;
  return Math.min(OLYMPIC_BAR[unit], ...seen);
}

const toStep = (value: number, step: number) => Math.round(value / step) * step;

/**
 * Whether a workout on `day` (the start of a day) ends a break: the one before it began more than a week
 * earlier. Never before the first workout, which has nothing to ease back from.
 */
export function endsBreak(last: number | null, day: number): boolean {
  return last !== null && last < addDays(day, -BREAK_DAYS);
}

export function suggestTarget({
  sessions,
  exercise,
  goal,
  unit,
  now,
  afterBreak = false,
}: {
  /** Newest first. */
  sessions: PastSession[];
  exercise: Pick<Exercise, 'name' | 'kind' | 'equipment'>;
  goal: TrainingGoal;
  unit: Unit;
  now: number;
  /** The workout ends a break (`endsBreak`): every target eases back, however recent its own last time. */
  afterBreak?: boolean;
}): Suggestion | null {
  const { kind } = exercise;
  const history = sessions
    .map((s) => ({ at: s.at, sets: working(s.sets, kind) }))
    .filter((s) => s.sets.length > 0);
  const last = history[0];
  if (!last) return null;

  const best = (sets: PastSet[]) => Math.max(...sets.map((s) => setScore(s, kind)));
  const slipping = history.length >= 3 && best(last.sets) < best(history[2].sets) * SLIPPING;
  const easeBack = afterBreak || slipping || now - last.at > LONG_GAP;

  if (kind === 'duration') {
    const seconds = Math.max(...last.sets.map((s) => s.seconds ?? 0));
    if (easeBack) return { weight_kg: null, reps: null, seconds: Math.round(seconds * BACK_OFF), why: 'Ease back' };
    return { weight_kg: null, reps: null, seconds: seconds + SECONDS_STEP, why: `Add ${SECONDS_STEP} seconds` };
  }

  const top = Math.max(...last.sets.map((s) => s.weight_kg ?? 0));
  const topSets = last.sets.filter((s) => (s.weight_kg ?? 0) === top);
  const reps = topSets.map((s) => s.reps ?? 0);
  const first = reps[0];
  const lowest = Math.min(...reps);
  const rpes = topSets.flatMap((s) => (s.rpe == null ? [] : [s.rpe]));
  const rpe = rpes.length > 0 ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null;
  const hard = topSets.some((s) => s.tag === 'failure') || (rpe ?? 0) >= HARD_RPE || (first - lowest) / first >= FADE;

  if (top <= 0) {
    // An assisted set keeps its help: only the reps move.
    const reps = (count: number, why: string) => ({ weight_kg: top < 0 ? top : null, reps: count, seconds: null, why });
    if (easeBack) return reps(Math.max(1, Math.round(first * BACK_OFF)), 'Ease back');
    return hard ? reps(first, 'Same reps') : reps(lowest + 1, 'One more rep');
  }

  // Heavy low reps suit the big lifts; small ones keep a safer range whatever the goal.
  const [low, high] = goal === 'strength' && !isCompound(exercise.name) ? repRanges.muscle : repRanges[goal];
  const weights = history.flatMap((s) => s.sets.flatMap((x) => (x.weight_kg ? [x.weight_kg] : [])));
  const step = loadStep(exercise.equipment, weights, unit);
  const load = (display: number, target: number, why: string): Suggestion => ({
    weight_kg: fromDisplayWeight(display, unit),
    reps: target,
    seconds: null,
    why,
  });
  const display = toDisplayWeight(top, unit);

  if (easeBack) {
    const floor = lightest(exercise, weights.map((kg) => toDisplayWeight(kg, unit)), step, unit);
    return load(Math.max(floor, toStep(display * BACK_OFF, step)), Math.max(low, Math.min(first, high)), 'Ease back');
  }
  if (hard) return load(display, Math.min(first, high), 'Same weight');
  if (lowest < low) return load(display, low, low - lowest === 1 ? 'One more rep' : 'More reps');

  const easy = rpe != null && rpe <= EASY_RPE;
  if (lowest >= high || easy) {
    const next = toStep(display + Math.max(step, toStep(display * LOAD_STEP, step)), step);
    // Epley's estimate of what last time's strength manages at the new weight.
    const estimate = Math.floor(30 * ((top * (1 + lowest / 30)) / fromDisplayWeight(next, unit) - 1));
    return load(next, Math.min(high, Math.max(low, estimate)), 'Add weight');
  }
  return load(display, Math.min(lowest + 1, high), 'One more rep');
}

/**
 * The sets a target would fill: the unfinished working sets at their heaviest weight, plus empty
 * ones, which leaves the ramp-up and back-off sets of a pyramid alone. Nothing once they match.
 */
export function setsToFill(
  sets: (Target & { id: string; tag: SetTag; completed_at: number | null })[],
  target: Target,
): string[] {
  const open = sets.filter((s) => s.completed_at == null && (s.tag === 'normal' || s.tag === 'failure'));
  const heaviest = Math.max(...open.map((s) => s.weight_kg ?? 0));
  const next = open.find((s) => (s.weight_kg ?? 0) === heaviest);
  if (!next) return [];
  const matches =
    Math.abs((next.weight_kg ?? 0) - (target.weight_kg ?? 0)) < 0.01 &&
    next.reps === target.reps &&
    next.seconds === target.seconds;
  if (matches) return [];
  const empty = (s: Target) => s.weight_kg == null && s.reps == null && s.seconds == null;
  return open.filter((s) => (s.weight_kg ?? 0) === heaviest || empty(s)).map((s) => s.id);
}
