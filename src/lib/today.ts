import type { Equipment, ExerciseKind, Muscle, SetTag, SetValues, Unit } from '@/db/types';

import { addDays, startOfDay, startOfWeek, weekdayName } from './days';
import { equipmentLabel, muscleLabel, withoutEquipment } from './labels';
import { bodyMuscles, facingOf, workedMuscles, type BodyMuscle, type WorkedMuscle } from './muscle-progress';
import { setScore } from './progress';
import { endsBreak, type PastSet, type Target } from './progression';
import { formatSetWithUnit, signedWeight } from './set-format';
import { formatDuration, formatHoursMinutes, toDisplayWeight } from './units';

/** What Today is about. */
export type TodayState = 'progress' | 'done' | 'first' | 'back' | 'rest' | 'ready';

/** A part of Today under its first screen. */
export type TodaySection = 'plan' | 'since' | 'next' | 'recovery' | 'bests' | 'others';

/**
 * What Today shows under its first screen, in order: before a workout, what it holds, and during one, how far each
 * exercise has got; after one, what it did and what comes next; on a rest day, what is still recovering.
 */
export const todaySections: Record<TodayState, TodaySection[]> = {
  ready: ['plan', 'recovery', 'bests', 'others'],
  back: ['plan', 'others'],
  first: ['plan', 'others'],
  progress: ['plan'],
  done: ['since', 'next', 'recovery', 'others'],
  rest: ['recovery', 'next', 'others'],
};

export function todayState({
  active,
  last,
  today,
  restDay,
}: {
  active: boolean;
  /** When the latest finished workout began; null before the first. */
  last: number | null;
  today: number;
  /** The weekly plan has today as a rest day. */
  restDay: boolean;
}): TodayState {
  if (active) return 'progress';
  if (last === null) return 'first';
  if (last >= today) return 'done';
  if (endsBreak(last, today)) return 'back';
  return restDay ? 'rest' : 'ready';
}

/** A day on This Week's path. */
export type WeekDay = 'done' | 'today' | 'next' | 'rest' | 'restToday' | 'restNext' | 'none';

/**
 * This week, Monday first. `trained` holds the days trained, 0 for Monday; `planned` the weekdays the
 * plan trains on, 0 for Sunday, and its other days are rest days. A planned day that passed without
 * training looks like a day with nothing planned: a miss isn't pointed out.
 */
export function weekDays(today: number, trained: number[], planned: Set<number>): WeekDay[] {
  const monday = startOfWeek(today);
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(monday, i);
    const rest = planned.size > 0 && !planned.has(new Date(day).getDay());
    if (trained.includes(i)) return 'done';
    if (day === today) return rest ? 'restToday' : 'today';
    if (day < today) return rest ? 'rest' : 'none';
    if (rest) return 'restNext';
    return planned.size > 0 ? 'next' : 'none';
  });
}

/** A workout chosen for today with Choose Another: a template's id, or null for an empty workout. */
export type TodayChoice = { at: number; template: string | null };

/** The setting that holds choosing `template` at `at`, now unless given. */
export function choiceSetting(template: string | null, at = Date.now()): string {
  return JSON.stringify({ at, template });
}

/**
 * Today's choice, from its setting, while it holds: made today, and no workout begun since has been
 * finished, so Up Next moves on once it's done. `lastStart` is when the latest finished workout began.
 */
export function todayChoice(setting: string, today: number, lastStart: number | null): TodayChoice | null {
  let choice: Partial<TodayChoice> | null;
  try {
    choice = JSON.parse(setting);
  } catch {
    return null;
  }
  if (typeof choice?.at !== 'number' || (choice.template !== null && typeof choice.template !== 'string')) return null;
  if (startOfDay(choice.at) !== today || (lastStart !== null && lastStart >= choice.at)) return null;
  return { at: choice.at, template: choice.template };
}

/** The week so far: "2 of 4" against the plan, "4 planned" before its first, "2 this week" without one. */
export function weekCount(trained: number, planned: number): string | null {
  if (planned > 0) return trained > 0 ? `${trained} of ${planned}` : `${planned} planned`;
  return trained > 0 ? `${trained} this week` : null;
}

/**
 * What a target asks beyond the last session's best, for the pill beside it: "+2.5 kg", "+1 rep",
 * "+5 s". Null when it asks no more, as when it eases back.
 */
export function targetGain(target: Target, last: PastSet[], unit: Unit): string | null {
  // As the target reads it: warm-ups and drop sets aren't what it builds on.
  const working = last.filter((set) => set.tag !== 'warmup' && set.tag !== 'drop');
  if (working.length === 0) return null;
  if (target.seconds != null) {
    const longest = Math.max(...working.map((set) => set.seconds ?? 0));
    return target.seconds > longest ? `+${target.seconds - longest} s` : null;
  }
  const shown = (kg: number | null) => toDisplayWeight(kg ?? 0, unit);
  const top = Math.max(...working.map((set) => shown(set.weight_kg)));
  const weight = shown(target.weight_kg);
  if (weight > top) return `+${Math.round((weight - top) * 100) / 100} ${unit}`;
  if (weight < top) return null;
  const fewest = Math.min(...working.filter((set) => shown(set.weight_kg) === top).map((set) => set.reps ?? 0));
  const more = (target.reps ?? 0) - fewest;
  return more > 0 ? `+${more} ${more === 1 ? 'rep' : 'reps'}` : null;
}

type Entry = { sets: { tag: SetTag; completed_at: number | null }[] };

/** A running workout's sets: how many are done, of how many. */
export function setProgress(exercises: Entry[]): { done: number; total: number } {
  const sets = exercises.flatMap((entry) => entry.sets);
  return { done: sets.filter((set) => set.completed_at != null).length, total: sets.length };
}

/** The most letters a greeting has beside the date before it's too small, or cut short. */
const GREETING = 26;

export function helloAt(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** What a page says hello with: the whole name, or its first word when that would be too long. */
export function greetingFor(hello: string, name: string): { hello: string; name: string } {
  const [first, ...rest] = name.trim().split(/\s+/);
  if (!first) return { hello, name: '' };
  const whole = [first, ...rest].join(' ');
  const said = `${hello},`;
  return { hello: said, name: `${said} ${whole}`.length <= GREETING ? whole : first };
}

/** Every one of an exercise's sets is done. */
export const allDone = ({ sets }: Entry) => sets.length > 0 && sets.every((set) => set.completed_at != null);

/** What a workout's exercises train, each counting its sets, or one before it has any. */
export function plannedWork(exercises: { name: string; muscle: Muscle; sets: number }[]): WorkedMuscle[] {
  return workedMuscles(exercises.map(({ name, muscle, sets }) => ({ name, muscle, sets: Math.max(1, sets) })));
}

/** The faintest a recovering muscle shows. */
const FAINTEST = 0.25;

/**
 * Recovering muscles as the body shows them: the more tired, the brighter, and each at least faintly.
 * Only the side of the body the most tired is on, so that's the side that faces you, as it's named first.
 */
export function recoveringWork(muscles: { muscle: Muscle; tiredness: number }[]): WorkedMuscle[] {
  const shown = muscles
    .filter((m): m is { muscle: BodyMuscle; tiredness: number } => (bodyMuscles as readonly Muscle[]).includes(m.muscle))
    .map(({ muscle, tiredness }) => ({ muscle, sets: Math.max(FAINTEST, tiredness) }))
    .sort((a, b) => b.sets - a.sets);
  return shown.filter((m) => facingOf(m.muscle) === facingOf(shown[0].muscle));
}

/** "Quads and Glutes recovering": the two most tired, given most tired first. */
export function recoveringNote(muscles: { muscle: Muscle }[]): string | undefined {
  if (muscles.length === 0) return undefined;
  return `${muscles
    .slice(0, 2)
    .map((m) => muscleLabel[m.muscle])
    .join(' and ')} recovering`;
}

/** "5 exercises · 55min" once the template has been done, "5 exercises · 16 sets" before. */
export function workoutSize(exercises: number, sets: number, seconds: number | null): string | undefined {
  if (exercises === 0) return undefined;
  const count = `${exercises} ${exercises === 1 ? 'exercise' : 'exercises'}`;
  if (seconds != null && seconds > 0) return `${count} · ${formatHoursMinutes(seconds)}`;
  return sets > 0 ? `${count} · ${sets} ${sets === 1 ? 'set' : 'sets'}` : count;
}

/** Why someone's very first workout is there to start. */
export const FIRST_WORKOUT = 'Your first workout';

/** A workout to start, as Today's first screen has it: its exercises, how much there is to do, and what that trains. */
export const toDo = (exercises: { name: string; muscle: Muscle; sets: number }[], seconds: number | null) => ({
  first: exercises.length > 0 ? exercises.map(({ name }) => withoutEquipment(name)) : undefined,
  size: workoutSize(exercises.length, exercises.reduce((sum, { sets }) => sum + sets, 0), seconds),
  worked: plannedWork(exercises),
  exercises,
});

/** A finished workout's big number and the word beside it: the weight lifted or, with none, its minutes. */
export function doneTotal(volumeKg: number, minutes: number, unit: Unit): { figures: string; word: string } {
  const whole = Math.round(toDisplayWeight(volumeKg, unit));
  return whole > 0 ? { figures: whole.toLocaleString(), word: unit } : { figures: String(minutes), word: 'min' };
}

/**
 * The first few names in a line, and how many more there are: "Squat, Bench Press, Row +2". With `room` for only so
 * many characters fewer are named, so that how many more there are is still said.
 */
export function firstNames(names: string[], count = 3, room = Infinity): string {
  const more = names.length - count;
  const line = `${names.slice(0, count).join(', ')}${more > 0 ? ` +${more}` : ''}`;
  return line.length > room && count > 1 && names.length > 1 ? firstNames(names, Math.min(count, names.length) - 1, room) : line;
}

/**
 * What Today's plan asks of an exercise: "3 × 8 · 130 kg", "3 × 12", "3 × 1:30". Without a target,
 * its sets alone ("3 sets"), or null with none either.
 */
export function planTarget(sets: number, target: Target | null, kind: ExerciseKind, unit: Unit): string | null {
  if (!target) return sets > 0 ? `${sets} ${sets === 1 ? 'set' : 'sets'}` : null;
  const count = Math.max(sets, 1);
  if (target.seconds != null) return `${count} × ${formatDuration(target.seconds)}`;
  const reps = `${count} × ${target.reps ?? 0}`;
  if (!target.weight_kg) return reps;
  return `${reps} · ${signedWeight(target.weight_kg, unit, kind === 'bodyweight_reps')} ${unit}`;
}

/** Last time's working sets in a line: "130 kg × 5, 5, 5", "12, 10, 9 reps", "1:30, 1:15". */
export function lastSets(sets: PastSet[], kind: ExerciseKind, unit: Unit): string | null {
  const working = sets.filter((set) => set.tag !== 'warmup');
  if (working.length === 0) return null;
  if (kind === 'duration') return working.map((set) => formatDuration(set.seconds ?? 0)).join(', ');
  const weights = [...new Set(working.map((set) => set.weight_kg ?? 0))];
  if (weights.length > 1) return working.map((set) => formatSetWithUnit(set, kind, unit)).join(', ');
  const reps = working.map((set) => set.reps ?? 0).join(', ');
  if (weights[0] === 0 && kind !== 'weight_reps') return `${reps} ${reps === '1' ? 'rep' : 'reps'}`;
  return `${signedWeight(weights[0], unit, kind === 'bodyweight_reps')} ${unit} × ${reps}`;
}

/** What the plan needs to hand, in the order it's first needed: "Barbell, Cable". Bodyweight needs nothing. */
export function planEquipment(exercises: { equipment: Equipment }[]): string | undefined {
  const needed = [...new Set(exercises.map((e) => e.equipment))].filter((e) => e !== 'bodyweight' && e !== 'other');
  return needed.length > 0 ? needed.map((e) => equipmentLabel[e]).join(', ') : undefined;
}

/** A template's muscles by the sets aimed at them, most first: "Quads, Glutes". */
export function templateMuscles(
  work: { template_id: string; muscle: Muscle; sets: number }[],
  templateId: string,
  count: number,
): string {
  const sets = new Map<Muscle, number>();
  for (const row of work) {
    if (row.template_id === templateId) sets.set(row.muscle, (sets.get(row.muscle) ?? 0) + Math.max(1, row.sets));
  }
  return [...sets]
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([muscle]) => muscleLabel[muscle])
    .join(', ');
}

/**
 * When a recovering muscle is rested: in hours until a day away, then the weekday. `text` is shown
 * ("9 h", "Fri"), `spoken` is for VoiceOver ("in 9 hours", "Friday").
 */
export function readyLabel(at: number, now: number): { text: string; spoken: string } {
  const hours = Math.ceil((at - now) / 3_600_000);
  if (hours < 24) return { text: `${hours} h`, spoken: `in ${hours} ${hours === 1 ? 'hour' : 'hours'}` };
  const weekday = new Date(at).getDay();
  return { text: weekdayName(weekday), spoken: weekdayName(weekday, 'long') };
}

type DoneExercise = {
  exercise_id: string;
  name: string;
  kind: ExerciseKind;
  unit: Unit | null;
  best: SetValues | null;
  record: boolean;
};
type EarlierEntry = {
  exercise_id: string;
  sets: (SetValues & { tag: SetTag; completed_at: number | null })[];
};

/**
 * What a finished workout did past the one before it, a row an exercise: its best set, and "New Best"
 * where that beat every workout before, else what it gained on the best set of the one before.
 * Exercises that gained nothing are left out.
 */
export function sinceLastTime(
  done: DoneExercise[],
  before: EarlierEntry[],
  unit: Unit,
): { exercise_id: string; name: string; set: string; gain: string }[] {
  const score = (set: SetValues, kind: ExerciseKind) => setScore({ ...set, tag: 'normal' }, kind);
  // An exercise done twice counts once, by its better set.
  const merged = new Map<string, DoneExercise>();
  for (const exercise of done) {
    const seen = merged.get(exercise.exercise_id);
    if (!seen) merged.set(exercise.exercise_id, exercise);
    else {
      const better = !seen.best || (exercise.best && score(exercise.best, exercise.kind) > score(seen.best, seen.kind));
      merged.set(exercise.exercise_id, { ...(better ? exercise : seen), record: seen.record || exercise.record });
    }
  }

  const rows: { exercise_id: string; name: string; set: string; gain: string }[] = [];
  for (const exercise of merged.values()) {
    if (!exercise.best) continue;
    const shown = exercise.unit ?? unit;
    let top: SetValues | null = null;
    for (const set of before.filter((entry) => entry.exercise_id === exercise.exercise_id).flatMap((entry) => entry.sets)) {
      if (set.completed_at == null || set.tag === 'warmup' || set.tag === 'drop') continue;
      if (score(set, exercise.kind) > (top ? score(top, exercise.kind) : 0)) top = set;
    }
    const gain = exercise.record
      ? 'New Best'
      : top && targetGain(exercise.best, [{ ...top, rpe: null, tag: 'normal' }], shown);
    if (!gain) continue;
    rows.push({
      exercise_id: exercise.exercise_id,
      name: withoutEquipment(exercise.name),
      set: formatSetWithUnit(exercise.best, exercise.kind, shown),
      gain,
    });
  }
  return rows;
}
