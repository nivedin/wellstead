import type { TrainingGoal } from '@/db/enums';
import { exerciseLibrary } from '@/db/exercise-library';

import { isCompound } from '../muscle-work';
import { FIRST_WORKOUT, templateMuscles, toDo } from '../today';
import type { Hero } from '../use-today';

/** How long someone has lifted, and what they train with. */
export type Years = 'new' | 'some' | 'long';
export type Gear = 'gym' | 'dumbbells' | 'none';

/** What a first plan is made from. */
export type PlanFor = {
  goal: TrainingGoal | null;
  years: Years | null;
  gear: Gear | null;
  /** The weekdays they train, 0 for Monday. */
  days: number[];
  /** What each weekday has once they've chosen, from Monday. Null where they haven't, and the plan gives those in turn. */
  week?: readonly (Kind | null)[] | null;
};

/** What they're to be told: that a rest is over, and when what's on tomorrow and whether they reached their protein, as the settings have a time: empty for never. */
export type Tells = { rest: boolean; tomorrow: string; protein: string };

/** Everything onboarding asks: null for what was skipped. */
export type Answers = Omit<PlanFor, 'days'> & {
  days: number[] | null;
  name: string;
  /** What they weigh, how tall they are, and their daily protein in grams. A weight that's `known` is as Health has it. */
  kg: number | null;
  known: boolean;
  cm: number | null;
  grams: number | null;
  tells: Tells | null;
};

export type PlannedTemplate = {
  name: string;
  /** Library names, each with its sets, and its reps or, for a hold, its seconds. */
  exercises: { name: string; sets: number; reps: number | null; seconds: number | null }[];
};

/** The workouts, and which weekday (0 is Sunday, as the schedule has them) each is on, by its place in them. */
export type Plan = { templates: PlannedTemplate[]; schedule: { weekday: number; template: number }[] };

/** What a day of training can be, in the order they're chosen from. */
const kinds = ['Full Body', 'Upper Body', 'Lower Body', 'Push Day', 'Pull Day', 'Leg Day'] as const;
export type Kind = (typeof kinds)[number];

/** Five exercises a day. In a gym, machines and dumbbells for someone new, which are safe to learn on; then the barbell. */
const exercises: Record<'new' | Gear, Partial<Record<Kind, string[]>>> = {
  new: {
    'Full Body': ['Leg Press (Machine)', 'Bench Press (Dumbbell)', 'Lat Pulldown (Cable)', 'Seated Overhead Press (Dumbbell)', 'Romanian Deadlift (Dumbbell)'],
    'Upper Body': ['Bench Press (Dumbbell)', 'Lat Pulldown (Cable)', 'Seated Overhead Press (Dumbbell)', 'Seated Cable Row', 'Bicep Curl (Dumbbell)'],
    'Lower Body': ['Leg Press (Machine)', 'Romanian Deadlift (Dumbbell)', 'Leg Extension (Machine)', 'Lying Leg Curl (Machine)', 'Standing Calf Raise (Machine)'],
    'Push Day': ['Bench Press (Dumbbell)', 'Seated Overhead Press (Dumbbell)', 'Incline Bench Press (Dumbbell)', 'Lateral Raise (Dumbbell)', 'Triceps Pushdown (Cable)'],
    'Pull Day': ['Lat Pulldown (Cable)', 'Seated Cable Row', 'Chest-Supported Row (Dumbbell)', 'Face Pull (Cable)', 'Bicep Curl (Dumbbell)'],
    'Leg Day': ['Leg Press (Machine)', 'Romanian Deadlift (Dumbbell)', 'Leg Extension (Machine)', 'Lying Leg Curl (Machine)', 'Standing Calf Raise (Machine)'],
  },
  gym: {
    'Full Body': ['Squat (Barbell)', 'Bench Press (Barbell)', 'Lat Pulldown (Cable)', 'Seated Overhead Press (Dumbbell)', 'Romanian Deadlift (Barbell)'],
    'Upper Body': ['Bench Press (Barbell)', 'Bent-Over Row (Barbell)', 'Seated Overhead Press (Dumbbell)', 'Lat Pulldown (Cable)', 'Bicep Curl (Dumbbell)'],
    'Lower Body': ['Squat (Barbell)', 'Romanian Deadlift (Barbell)', 'Leg Press (Machine)', 'Lying Leg Curl (Machine)', 'Standing Calf Raise (Machine)'],
    'Push Day': ['Bench Press (Barbell)', 'Seated Overhead Press (Dumbbell)', 'Incline Bench Press (Dumbbell)', 'Lateral Raise (Dumbbell)', 'Triceps Pushdown (Cable)'],
    'Pull Day': ['Bent-Over Row (Barbell)', 'Lat Pulldown (Cable)', 'Seated Cable Row', 'Face Pull (Cable)', 'Bicep Curl (Dumbbell)'],
    'Leg Day': ['Squat (Barbell)', 'Romanian Deadlift (Barbell)', 'Leg Press (Machine)', 'Lying Leg Curl (Machine)', 'Standing Calf Raise (Machine)'],
  },
  dumbbells: {
    'Full Body': ['Goblet Squat (Dumbbell)', 'Bench Press (Dumbbell)', 'One-Arm Row (Dumbbell)', 'Seated Overhead Press (Dumbbell)', 'Romanian Deadlift (Dumbbell)'],
    'Upper Body': ['Bench Press (Dumbbell)', 'One-Arm Row (Dumbbell)', 'Seated Overhead Press (Dumbbell)', 'Lateral Raise (Dumbbell)', 'Bicep Curl (Dumbbell)'],
    'Lower Body': ['Goblet Squat (Dumbbell)', 'Romanian Deadlift (Dumbbell)', 'Lunge (Dumbbell)', 'Glute Bridge', 'Calf Raise (Dumbbell)'],
    'Push Day': ['Bench Press (Dumbbell)', 'Seated Overhead Press (Dumbbell)', 'Chest Fly (Dumbbell)', 'Lateral Raise (Dumbbell)', 'Overhead Triceps Extension (Dumbbell)'],
    'Pull Day': ['One-Arm Row (Dumbbell)', 'Pullover (Dumbbell)', 'Rear Delt Fly (Dumbbell)', 'Bicep Curl (Dumbbell)', 'Hammer Curl (Dumbbell)'],
    'Leg Day': ['Goblet Squat (Dumbbell)', 'Romanian Deadlift (Dumbbell)', 'Lunge (Dumbbell)', 'Glute Bridge', 'Calf Raise (Dumbbell)'],
  },
  // There's nothing to pull on, so it's never a day of its own.
  none: {
    'Full Body': ['Air Squat', 'Push-Up', 'Glute Bridge', 'Pike Push-Up', 'Plank'],
    'Upper Body': ['Push-Up', 'Pike Push-Up', 'Diamond Push-Up', 'Bench Dip', 'Plank'],
    'Lower Body': ['Air Squat', 'Glute Bridge', 'Calf Raise', 'Lying Leg Raise', 'Wall Sit'],
  },
};

/** What there is to choose from with what they have, and what a day is instead where it can't be had. */
export const kindsWith = (gear: Gear | null) => kinds.filter((kind) => exercises[gear ?? 'gym'][kind]);
const halves: Partial<Record<Kind, Kind>> = { 'Push Day': 'Upper Body', 'Pull Day': 'Upper Body', 'Leg Day': 'Lower Body' };
const withGear = (kind: Kind, gear: Gear | null): Kind => (gear === 'none' && halves[kind]) || kind;

/** Held for time rather than done for reps. */
const HOLDS = new Set(['Plank', 'Wall Sit']);
const HOLD_SECONDS = 30;
/** How many sets of each exercise a plan has. */
export const setsOf: Record<Years, number> = { new: 2, some: 3, long: 3 };

/** How many of the library's exercises there are for what they train with: what needs nothing is for everyone. */
const has = (...equipment: string[]) => exerciseLibrary.filter((exercise) => equipment.includes(exercise.equipment)).length;
export const exercisesFor: Record<Gear, number> = {
  gym: exerciseLibrary.length,
  dumbbells: has('dumbbell', 'bodyweight'),
  none: has('bodyweight'),
};

/** The whole body up to three days a week, halves of it on four, and a split on more. */
function splitOf(count: number, gear: Gear | null): Kind[] {
  if (count <= 3) return ['Full Body'];
  if (count === 4 || gear === 'none') return ['Upper Body', 'Lower Body'];
  return ['Push Day', 'Pull Day', 'Leg Day'];
}

/** What a plan has on each day of the week, from Monday: null for a rest day. */
export const weekOf = ({ templates, schedule }: Plan): (PlannedTemplate | null)[] =>
  Array.from({ length: 7 }, (_, day) => {
    const on = schedule.find(({ weekday }) => weekday === (day + 1) % 7);
    return on ? templates[on.template] : null;
  });

/** The days someone trains when they haven't said, by how long they've lifted: 0 for Monday. */
const usualDays: Record<Years, number[]> = { new: [0, 2, 4], some: [0, 1, 3, 5], long: [0, 1, 2, 4, 5] };

export const daysFor = ({ days, years }: Pick<Answers, 'days' | 'years'>) => days ?? usualDays[years ?? 'new'];

/**
 * Which workout each of these weekdays has, in turn. The week comes round again, and where that would be the same one two
 * days running, one's passed over if it helps.
 */
function inTurn(weekdays: number[], workouts: number): number[] {
  const ways = weekdays.map((_, after) => weekdays.map((_, i) => (i + (i >= weekdays.length - after ? 1 : 0)) % workouts));
  const twice = (way: number[]) => way.filter((workout, i) => workout === way[weekdays.indexOf((weekdays[i] + 1) % 7)]).length;
  return ways.reduce((best, way) => (twice(way) < twice(best) ? way : best));
}

/** Their days as the schedule has them, from `today` on (0 is Sunday). */
const aheadOf = (days: readonly number[], today: number) =>
  days.map((day) => (day + 1) % 7).sort((a, b) => ((a - today + 7) % 7) - ((b - today + 7) % 7));

/** What each weekday has, from Monday: what they chose, or the split's workouts in turn from `today` on. Null for rest. */
export function weekFor({ gear, days, week }: Pick<PlanFor, 'gear' | 'week'> & { days: readonly number[] }, today: number): (Kind | null)[] {
  const ahead = aheadOf(days, today);
  const split = splitOf(days.length, gear);
  const turns = inTurn(ahead, split.length);
  return Array.from({ length: 7 }, (_, day) => {
    if (!days.includes(day)) return null;
    const own = week?.[day];
    return own ? withGear(own, gear) : split[turns[ahead.indexOf((day + 1) % 7)]];
  });
}

/** What suits a day that's added to a week they've chosen: of the workouts they gave its days, one that no day has any more, or the one that's furthest from it either way. */
export function kindFor({ gear, days, week }: { gear: Gear | null; days: readonly number[]; week: readonly (Kind | null)[] }, day: number): Kind {
  const on = week.map((kind) => kind && withGear(kind, gear));
  const away = (kind: Kind) => Math.min(...days.flatMap((other) => (on[other] === kind ? [(day - other + 7) % 7, (other - day + 7) % 7] : [])));
  return kinds.filter((kind) => on.includes(kind)).reduce((best, kind) => (away(kind) > away(best) ? kind : best));
}

/** A first plan, its first workout on the first of their days from `today` on (0 is Sunday). */
export function planFor({ goal, years, gear, days, week }: PlanFor, today: number): Plan {
  const from = exercises[(gear ?? 'gym') === 'gym' ? (years === 'some' || years === 'long' ? 'gym' : 'new') : gear!];
  const on = weekFor({ gear, days, week }, today);
  const names = kinds.filter((kind) => on.includes(kind));
  return {
    templates: names.map((name) => ({
      name,
      exercises: from[name]!.map((exercise) => ({
        name: exercise,
        sets: setsOf[years ?? 'new'],
        reps: HOLDS.has(exercise) ? null : goal === 'strength' && gear !== 'none' && isCompound(exercise) ? 5 : 10,
        seconds: HOLDS.has(exercise) ? HOLD_SECONDS : null,
      })),
    })),
    schedule: aheadOf(days, today).map((weekday) => ({ weekday, template: names.indexOf(on[(weekday + 6) % 7]!) })),
  };
}

const muscles = new Map(exerciseLibrary.map(({ name, muscle }) => [name, muscle]));

/** What Today opens with for someone new, before their plan is kept: its first workout, the same as Today has it after. */
export function firstToday({ templates, schedule }: Plan) {
  const { name, exercises } = templates[schedule[0].template];
  const known = exercises.flatMap(({ name, sets }) => {
    const muscle = muscles.get(name);
    return muscle ? [{ name, muscle, sets }] : [];
  });
  return { state: 'first', name, reason: FIRST_WORKOUT, ...toDo(known, null) } satisfies Hero;
}

/** What a planned workout is for, the most first: "Chest, Shoulders, Triceps". */
export const trainsOf = ({ exercises }: PlannedTemplate) =>
  templateMuscles(
    exercises.flatMap(({ name, sets }) => {
      const muscle = muscles.get(name);
      return muscle ? [{ template_id: '', muscle, sets }] : [];
    }),
    '',
    4,
  );
