import { accents, type AccentId } from '@/constants/accents';
import type { Exercise, SetValues, Unit, WorkoutSet } from '@/db/types';
import { matchPrevious, type WorkoutDetail } from '@/db/workouts';

import { withoutEquipment } from './labels';
import { groupOf, setsAhead, type Now } from './one/now';
import { recolored } from './one/recolor';
import { filledFrom } from './one/values';
import { logTitle, setTitle } from './one/words';
import { restAfter } from './rest-after';
import { formatToDo, formatToDoWithUnit, hasValues, signedWeight } from './set-format';
import type { Drawn } from './shown';
import { completedVolume } from './training';
import { formatDuration, toDisplayWeight } from './units';
import { lastChecked, type Focus } from './voice-set';

/**
 * What the card on the Lock Screen is given while a workout's under way. It goes on by itself from there, as iOS and
 * Android run a tap on it with none of the app's JavaScript: `Card.swift` in `targets/widgets/Core` and `Card.kt` in
 * `modules/home-widgets` read this and must match it.
 */
export type CardPlan = {
  workout: string;
  name: string;
  startedAt: number;
  /** Sets done, and all there are. */
  done: number;
  of: number;
  /** The sets still to do, in the order they come, and after them what the card says once they're done. */
  sets: CardSet[];
  rest: { from: number; to: number; quiet: boolean } | null;
  /** No rest's end is told, one that's begun on the card neither. */
  quiet: boolean;
  /** When the first of the sets, a timed one, began. */
  heldFrom: number | null;
  look: CardLook;
};

export type CardSet = {
  id: string;
  lift: string;
  /** "80 kg × 5", and as the Dynamic Island has room for: "80 × 5". */
  load: string;
  brief: string;
  /** "Set 3 of 4", and on its button "Log Set 3 of 4". */
  place: string;
  action: string;
  /** How many of its lift's sets are before it, and how many there are: Android's bar is in as many parts. */
  before: number;
  among: number;
  /** What its button does: log it there and then, start its count, or open the app. */
  does: 'log' | 'hold' | 'open';
  /** The seconds a timed one is held for: 0 with no time to reach. */
  hold: number;
  /** The seconds of rest after it. */
  rest: number;
  /** The first of an exercise after another's. */
  fresh: boolean;
  /** The body, what the lift trains lit. */
  picture: Drawn;
};

/** The accent's own shades of the hot bar and its light, as "#RRGGBB": the card is dark in both themes. */
export type CardLook = {
  accent: string;
  hot: string;
  rim: string;
  inner: string;
  core: string;
  haze: string;
  /** The clock's foot, and over it, lit by the bar it stands on. */
  foot: string;
  glow: string;
  /** The light behind the body. */
  pool: string;
};

/** What was tapped on the card, and when. The app writes it down when it next runs. */
export type CardTap = {
  id: string;
  workout: string;
  /** The set it was tapped for: the one done, or the one a rest comes before. */
  set: string;
  kind: 'log' | 'hold' | 'stop' | 'more' | 'skip';
  at: number;
  /** What a timed set was held for. */
  seconds?: number;
  /** When the rest it began or moved ends, or a timed set's time is reached. */
  to?: number;
};

/** The name the last entry goes by, once there's no set left. */
export const LAST = 'last';

export const cardLook = (accent: AccentId): CardLook => {
  const shade = (hex: string) => recolored(hex, accent);
  return {
    accent: accents[accent].dark,
    hot: shade('#FF3D6E'),
    rim: shade('#FF5C7C'),
    inner: shade('#FFB2C2'),
    core: shade('#FFF0F3'),
    haze: shade('#F04064'),
    foot: shade('#FF8FA6'),
    glow: shade('#FFD3DB'),
    pool: shade('#78545C'),
  };
};

type Given = {
  workout: WorkoutDetail;
  /** Last time's sets of each exercise. */
  previous: Map<string, WorkoutSet[]>;
  focus: Focus | null;
  /** The timed set being counted. */
  running: { setId: string; startedAt: number } | null;
  unit: Unit;
  defaultRest: number;
  accent: AccentId;
  /** The end of a rest whose end isn't this phone's to tell; and whether it's to tell of any. */
  quietRest: number | null;
  restAlerts: boolean;
  /** An exercise's picture, or the whole workout's with none. */
  picture: (exercise: Exercise | null) => Drawn;
};

export function cardPlan({
  workout,
  previous,
  focus,
  running,
  unit,
  defaultRest,
  accent,
  quietRest,
  restAlerts,
  picture,
}: Given): CardPlan {
  const order = setsAhead(workout, focus);
  // A set being timed is the one that's up, whichever it is.
  const held = running && order.find((now) => now.set.id === running.setId);
  const ahead = held ? [held, ...order.filter((now) => now !== held)] : order;
  const last = lastChecked(workout);
  const all = workout.exercises.flatMap((e) => e.sets);
  const fillOf = ({ entry, set }: Now) =>
    filledFrom(set, matchPrevious(entry.sets, previous.get(entry.exercise_id) ?? []).get(set.id));

  const sets = ahead.map((now, i): CardSet => {
    const { entry, set } = now;
    const { exercise } = entry;
    const values = fillOf(now);
    const known = hasValues(values, exercise.kind);
    const timed = exercise.kind === 'duration';
    const next = ahead[i + 1];
    const before = i > 0 ? ahead[i - 1].entry : last?.entry;
    // As in the app, only a planned workout's last set has none: after one added since, there may well be another.
    const rest = next || set.created_at > workout.created_at ? restAfter(workout, entry, defaultRest) : 0;
    const straight = next && rest === 0 && next.entry.id !== entry.id && groupOf(workout, entry).length > 1;
    return {
      id: set.id,
      lift: withoutEquipment(exercise.name),
      load: loadOf(values, exercise, exercise.unit ?? unit),
      brief: known ? formatToDo(values, exercise.kind, exercise.unit ?? unit) : '',
      place: setTitle(entry.sets, set),
      before: entry.sets.findIndex((s) => s.id === set.id),
      among: entry.sets.length,
      action: timed
        ? 'Start'
        : known
          ? logTitle(entry.sets, set, straight ? next.entry.exercise.name : undefined)
          : 'Enter Reps',
      does: timed ? 'hold' : known ? 'log' : 'open',
      hold: timed ? (values.seconds ?? 0) : 0,
      rest,
      fresh: before !== undefined && before.id !== entry.id,
      picture: picture(exercise),
    };
  });

  const { rest_ends_at: to, rest_seconds: seconds } = workout;
  return {
    workout: workout.id,
    name: short(workout.name),
    startedAt: workout.started_at,
    done: all.length - ahead.length,
    of: all.length,
    sets: [...sets, { ...lastOf(workout, ahead.map((now) => ({ ...now.set, ...fillOf(now) })), unit), picture: picture(null) }],
    rest: to == null ? null : { from: to - (seconds ?? 0) * 1000, to, quiet: to === quietRest },
    quiet: !restAlerts,
    heldFrom: held ? running.startedAt : null,
    look: cardLook(accent),
  };
}

/** A workout's name with room left beside it for the time. */
const NAME = 20;
const short = (name: string) => ([...name].length > NAME ? `${[...name].slice(0, NAME - 1).join('').trimEnd()}…` : name);

function loadOf(values: SetValues, exercise: Pick<Exercise, 'kind'>, unit: Unit): string {
  if (exercise.kind === 'duration') return values.seconds == null ? '' : formatDuration(values.seconds);
  if (hasValues(values, exercise.kind)) return formatToDoWithUnit(values, exercise.kind, unit);
  return values.weight_kg ? `${signedWeight(values.weight_kg, unit, exercise.kind === 'bodyweight_reps')} ${unit}` : '';
}

/** What the card comes to once every set's done: all the weight lifted, or with none how many sets. */
function lastOf(workout: WorkoutDetail, toDo: WorkoutSet[], unit: Unit): Omit<CardSet, 'picture'> {
  const none = workout.exercises.length === 0;
  const filled = new Map(toDo.map((set) => [set.id, set]));
  const sets = workout.exercises.flatMap((e) => e.sets).map((set) => filled.get(set.id) ?? set);
  const volume = Math.round(toDisplayWeight(completedVolume(sets.map((s) => ({ ...s, completed_at: s.completed_at ?? 1 }))), unit));
  const load = volume > 0 ? `${volume.toLocaleString()} ${unit}` : `${sets.length} ${sets.length === 1 ? 'set' : 'sets'}`;
  return {
    id: LAST,
    lift: none ? 'No Exercises Yet' : 'All Sets Done',
    load: none ? '' : load,
    brief: none ? '' : 'Done',
    place: '',
    action: none ? 'Add Exercises' : 'Finish Workout',
    before: sets.length,
    among: sets.length,
    does: 'open',
    hold: 0,
    rest: 0,
    fresh: true,
  };
}
