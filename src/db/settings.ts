import { isAccentId, type AccentId } from '../constants/accents';
import { nearestWaterGoal } from '../lib/units';

import { ownerOf } from './owner';
import { exclusive, transaction } from './transaction';
import { trainingGoals, type Db, type TrainingGoal, type Unit } from './types';

/** How a workout in progress is shown: every exercise with its sets, or the set to do now and nothing else. */
export const workoutViews = ['table', 'one'] as const;
export type WorkoutView = (typeof workoutViews)[number];

export type Settings = {
  unit: Unit;
  default_rest_seconds: number;
  water_goal_ml: number;
  step_goal: number;
  /** Grams a day; 0 until there's a goal. */
  protein_goal: number;
  water_reminders: boolean;
  /** When planned days remind, as "18:30". Empty while the reminder is off. */
  workout_reminder: string;
  /** When the evening before a planned day names its workout, as `workout_reminder`. */
  evening_reminder: string;
  /** When Sunday says the week's review is ready, as `workout_reminder`. */
  review_reminder: string;
  /** When a day short of its protein asks whether the goal was reached, as `workout_reminder`. */
  protein_reminder: string;
  /** Whether the phone says a rest is over while another app is in front. */
  rest_alerts: boolean;
  /** Notifications were allowed with no timer to ring yet: Android's switch for alarms is asked for at the first. */
  alarms_due: boolean;
  interval_work: number;
  interval_rest: number;
  interval_rounds: number;
  accent: AccentId;
  training_goal: TrainingGoal;
  /** Off once the health app is disconnected in Settings: steps aren't read, whatever the system allows. */
  health_connected: boolean;
  background_steps_asked: boolean;
  /** Whether finished workouts and body weights are saved to Health Connect from this phone. */
  health_write: boolean;
  /** Nothing logged before this is saved to Health Connect: 30 days before saving was first turned on. */
  health_write_since: number;
  /** Whether Health Connect let heart rate be written at the last save: given since, what waited is saved. */
  health_heart: boolean;
  /** Empty until it's given. */
  name: string;
  onboarded: boolean;
  /**
   * Whether Claude may read workouts, exercises, and what it's given to read, without asking each time. An older
   * answer, `ai_consent`, was given before photos could be sent, and isn't read.
   */
  ai_allow: boolean;
  /** Whether AI Review is told a workout's heart rate: its own switch, off until it's turned on. */
  ai_heart: boolean;
  /** Whether "Log 80 kilos for 8" is heard during a workout. This phone's own: its microphone was allowed here. */
  voice_logging: boolean;
  /** The workout chosen for today with Choose Another, as `choiceSetting` writes it; empty without one. This phone's own. */
  today_choice: string;
  /** The share card last saved or sent, which the share screen opens on next; empty before any. */
  share_card: string;
  /** Chosen in Settings or in a workout's own menu, and kept for every workout after. */
  workout_view: WorkoutView;
  /** Whether they train other people: the app has Clients. This phone's own, as its clients are. */
  trainer: boolean;
};

/** Of the person. The rest is of the phone, so a trainer's holds for every client on it. */
const personal: readonly string[] = ['name', 'training_goal', 'today_choice'] satisfies (keyof Settings)[];
/** What the phone does for the trainer alone: it never listens in on a client, nor puts their workouts with the trainer's health. */
const never = { voice_logging: 'false', health_connected: 'false', health_write: 'false' };

async function stored(db: Db): Promise<Record<string, string>> {
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM setting');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function getSettings(db: Db): Promise<Settings> {
  let map = await stored(ownerOf(db));
  if (ownerOf(db) !== db) {
    const theirs = await stored(db);
    map = { ...map, ...never, ...Object.fromEntries(personal.map((key) => [key, theirs[key]])) };
  }
  return {
    unit: map.unit === 'lb' ? 'lb' : 'kg',
    default_rest_seconds: Number(map.default_rest_seconds ?? 90),
    water_goal_ml: Number(map.water_goal_ml ?? 2500),
    step_goal: Number(map.step_goal ?? 10000),
    protein_goal: Number(map.protein_goal ?? 0),
    water_reminders: map.water_reminders !== 'false',
    workout_reminder: map.workout_reminder ?? '',
    evening_reminder: map.evening_reminder ?? '21:00',
    review_reminder: map.review_reminder ?? '20:00',
    protein_reminder: map.protein_reminder ?? '',
    rest_alerts: map.rest_alerts !== 'false',
    alarms_due: map.alarms_due === 'true',
    interval_work: Number(map.interval_work ?? 40),
    interval_rest: Number(map.interval_rest ?? 20),
    interval_rounds: Number(map.interval_rounds ?? 8),
    accent: isAccentId(map.accent) ? map.accent : 'burgundy',
    training_goal: trainingGoals.find((goal) => goal === map.training_goal) ?? 'muscle',
    health_connected: map.health_connected !== 'false',
    background_steps_asked: map.background_steps_asked === 'true',
    health_write: map.health_write === 'true',
    health_write_since: Number(map.health_write_since ?? 0),
    health_heart: map.health_heart === 'true',
    name: map.name ?? '',
    onboarded: map.onboarded === 'true',
    ai_allow: map.ai_allow === 'true',
    ai_heart: map.ai_heart === 'true',
    voice_logging: map.voice_logging === 'true',
    today_choice: map.today_choice ?? '',
    share_card: map.share_card ?? '',
    workout_view: workoutViews.find((view) => view === map.workout_view) ?? 'table',
    trainer: map.trainer === 'true',
  };
}

/** In turn with every other write, so settings typed a keystroke apart are stored in that order. Not for use inside a transaction. */
export async function updateSetting<K extends keyof Settings>(db: Db, key: K, value: Settings[K]): Promise<void> {
  const holds = personal.includes(key) ? db : ownerOf(db);
  await exclusive(holds, () => writeSetting(holds, key, value));
}

/** The write itself, for use inside a transaction. Anywhere else, `updateSetting`. */
export async function writeSetting<K extends keyof Settings>(db: Db, key: K, value: Settings[K]): Promise<void> {
  await db.runAsync(
    `INSERT INTO setting (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    key,
    String(value),
    Date.now(),
  );
}

/** Changes the unit. Water is shown in it too, so the water goal moves to the nearest one offered in it. */
export async function setUnit(db: Db, unit: Unit): Promise<void> {
  await transaction(db, async () => {
    const { water_goal_ml } = await getSettings(db);
    await writeSetting(db, 'unit', unit);
    const goal = nearestWaterGoal(water_goal_ml, unit);
    if (goal !== water_goal_ml) await writeSetting(db, 'water_goal_ml', goal);
  });
}
