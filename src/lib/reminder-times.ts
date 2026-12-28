import { addDays, startOfDay, startOfWeek } from './days';
import type { Note } from './shown';

const GAP = 2 * 3_600_000;
const FIRST_HOUR = 9;
const LAST_HOUR = 21;

function atHour(at: number, hour: number): number {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour).getTime();
}

/** Only daytime counts toward a gap: before 9:00 it starts at 9:00, after 21:00 the next morning. */
function daytime(at: number): number {
  if (at < atHour(at, FIRST_HOUR)) return atHour(at, FIRST_HOUR);
  if (at >= atHour(at, LAST_HOUR)) return atHour(addDays(startOfDay(at), 1), FIRST_HOUR);
  return at;
}

/**
 * When to remind about water: after every 2 daytime hours without a drink, from the last one,
 * through the end of tomorrow. With today's goal met, the gaps start again tomorrow morning.
 * None before the first drink is ever logged.
 */
export function waterReminderTimes(lastDrinkAt: number | null, now: number, goalMet: boolean): number[] {
  if (lastDrinkAt === null) return [];
  const end = atHour(addDays(startOfDay(now), 1), LAST_HOUR);
  const tomorrowMorning = atHour(addDays(startOfDay(now), 1), FIRST_HOUR);
  const times: number[] = [];
  let from = daytime(goalMet ? Math.max(lastDrinkAt, tomorrowMorning) : lastDrinkAt);
  while (from + GAP <= end) {
    let at = from + GAP;
    // A gap still open at 21:00 carries over: the rest of it counts from 9:00.
    if (at > atHour(from, LAST_HOUR))
      at = atHour(addDays(startOfDay(from), 1), FIRST_HOUR) + (at - atHour(from, LAST_HOUR));
    if (at > end) break;
    if (at > now) times.push(at);
    from = at;
  }
  return times;
}

/** A time of day. */
export type ReminderTime = { hour: number; minute: number };

/** Reads the `workout_reminder` setting: "18:30", or null while it's empty and the reminder is off. */
export function parseReminderTime(setting: string): ReminderTime | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(setting);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour < 24 && minute < 60 ? { hour, minute } : null;
}

/** A time as the `workout_reminder` setting holds it. */
export function reminderSetting({ hour, minute }: ReminderTime): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** "6:30 PM", or "18:30" where the clock runs to 24. */
export function formatReminderTime({ hour, minute }: ReminderTime, hour12: boolean): string {
  const minutes = String(minute).padStart(2, '0');
  return hour12 ? `${hour % 12 || 12}:${minutes} ${hour < 12 ? 'AM' : 'PM'}` : `${hour}:${minutes}`;
}

/**
 * From `start` to `end`, as two times of day: "7:30" and "8:28 PM", with AM or PM on both when the
 * stretch crosses noon or midnight, or "19:30" and "20:28" where the clock runs to 24. `bare` leaves
 * AM and PM off, for times read under a date line that already has them, unless the stretch runs
 * 12 hours or more and the line can't tell them apart.
 */
export function formatTimeSpan(start: number, end: number, hour12: boolean, bare = false): [string, string] {
  const [from, to] = [new Date(start), new Date(end)].map((d) => ({ hour: d.getHours(), minute: d.getMinutes() }));
  const long = end - start >= 12 * 3_600_000;
  const crosses = long || from.hour < 12 !== to.hour < 12;
  const withoutPeriod = ({ hour, minute }: ReminderTime) => `${hour % 12 || 12}:${String(minute).padStart(2, '0')}`;
  if (hour12 && bare && !long) return [withoutPeriod(from), withoutPeriod(to)];
  if (!hour12 || crosses) return [formatReminderTime(from, hour12), formatReminderTime(to, hour12)];
  return [withoutPeriod(from), formatReminderTime(to, true)];
}

export type WorkoutReminder = {
  /** As `Date.getDay` numbers it. */
  weekday: number;
  /** The day's template. */
  title: string;
  /** When it fires, for one that fires once. Without it, it repeats every week. */
  at?: number;
};

/** How many weeks a day that can't repeat yet is reminded for, should the app stay closed. */
const WEEKS_AHEAD = 4;

/**
 * The reminders for a week's plan, `planned` holding each planned weekday's template name: one a
 * week for each, at `time`. A weekly reminder can't skip a week, so on a day already trained whose
 * time is still to come, that day's is set for each of the coming weeks instead, and repeats again
 * from the next time this runs after today's has passed.
 */
export function workoutReminders(
  planned: ReadonlyMap<number, string>,
  time: ReminderTime,
  now: number,
  trainedToday: boolean,
): WorkoutReminder[] {
  const today = startOfDay(now);
  const onDay = (day: number) => {
    const d = new Date(day);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), time.hour, time.minute).getTime();
  };
  const skipToday = trainedToday && onDay(today) > now;
  return [...planned]
    .sort(([a], [b]) => a - b)
    .flatMap(([weekday, title]): WorkoutReminder[] => {
      if (!skipToday || weekday !== new Date(today).getDay()) return [{ weekday, title }];
      return Array.from({ length: WEEKS_AHEAD }, (_, week) => ({
        weekday,
        title,
        at: onDay(addDays(today, 7 * (week + 1))),
      }));
    });
}

export type NightReminder = {
  /** Unique among them, and `review` for the one that opens the Weekly Review. */
  id: string;
  title: string;
  body?: string;
  /** What it opens to. */
  note?: Note;
  /** Repeats every week on this day, as `Date.getDay` numbers it; or `at`, once. */
  weekday?: number;
  at?: number;
};

/** A planned workout as a reminder tells of it: "Deadlift, Barbell Row +4 · 50 min". */
export type ToldWorkout = { name: string; line?: string; note?: Note };

const SUNDAY = 0;

/**
 * The evening before each planned day, naming its workout; none before a rest day. And on Sunday,
 * the week's review, once there's something in it. Sunday evening sends one, not two: the review's,
 * which then names Monday's workout itself.
 */
export function nightReminders({
  planned,
  evening,
  review,
  now,
  week,
}: {
  /** Each planned weekday's workout. */
  planned: ReadonlyMap<number, ToldWorkout>;
  /** When each reminds; null while it's off. */
  evening: ReminderTime | null;
  review: ReminderTime | null;
  now: number;
  /** How many workouts this week has, and what its review opens to. */
  week: { workouts: number; note?: Note };
}): NightReminder[] {
  const reminders: NightReminder[] = [];
  const at = (day: number, { hour, minute }: ReminderTime) => {
    const d = new Date(day);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, minute).getTime();
  };
  const sunday = addDays(startOfWeek(startOfDay(now)), 6);
  const reviewed = review !== null && week.workouts > 0;

  if (evening) {
    for (const [weekday, { name, line, note }] of [...planned].sort(([a], [b]) => a - b)) {
      const before = (weekday + 6) % 7;
      const says = { title: `Tomorrow: ${name}`, body: line, note };
      if (before !== SUNDAY || !reviewed) {
        reminders.push({ id: `evening-${weekday}`, ...says, weekday: before });
        continue;
      }
      // A weekly reminder can't skip this Sunday, so the ones after it are set one by one.
      for (let week = 1; week <= WEEKS_AHEAD; week++) {
        reminders.push({ id: `evening-${weekday}-${week}`, ...says, at: at(addDays(sunday, 7 * week), evening) });
      }
    }
  }
  if (reviewed && at(sunday, review) > now) {
    const monday = evening && planned.get(1);
    reminders.push({
      id: 'review',
      title: 'Your Week Is Ready',
      body: `${week.workouts} ${week.workouts === 1 ? 'workout' : 'workouts'}${monday ? ` · Tomorrow: ${monday.name}` : ''}`,
      note: week.note,
      at: at(sunday, review),
    });
  }
  return reminders;
}

/** How many nights ahead the question's set for: should the app stay closed longer, it stops asking. */
const NIGHTS = 7;

/** When to ask whether a day's protein was reached: each night at `time`, tonight only while it's `short`. */
export function proteinQuestions(time: ReminderTime, now: number, short: boolean): { day: number; at: number }[] {
  const today = startOfDay(now);
  return Array.from({ length: NIGHTS }, (_, i) => {
    const day = addDays(today, i);
    const d = new Date(day);
    return { day, at: new Date(d.getFullYear(), d.getMonth(), d.getDate(), time.hour, time.minute).getTime() };
  }).filter(({ day, at }) => at > now && (short || day !== today));
}
