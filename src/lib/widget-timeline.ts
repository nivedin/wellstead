import { addDays, startOfDay, startOfWeek, weekdayNames } from './days';
import type { WidgetData } from './widget-data';

/**
 * What the iPhone's widgets draw. iOS only redraws a widget at the times it's given, so each write
 * carries the next two weeks, one entry per midnight, with the rules Android applies as it draws
 * already applied here. Nothing in them is null: a key is left out instead.
 */

export type UpNextProps = {
  label?: string;
  name: string;
  exercises?: string;
  reason?: string;
  action: 'Start' | 'Resume' | 'Open';
  /** A link to `/start` already carries the key. */
  url: string;
  colors: WidgetData['colors'];
};

export type WeekDay = {
  letter: string;
  trained: boolean;
  today: boolean;
  /** The bar's share of the chart's height, at least 10/36. Left out with no steps that day. */
  bar?: number;
};

export type ThisWeekProps = {
  count: number;
  streak: number;
  /** "6,420", or "–" until read today. Left out with steps off. */
  steps?: string;
  /** Whether the bars' row shows: steps are on and read this week. */
  bars: boolean;
  days: WeekDay[];
  fill: string;
  /** The chart in words, for VoiceOver. */
  label: string;
};

/** Steps as last read: each day's from the Monday at `start`, and `at` when they were read. */
export type StepsReading = { start: number; days: number[]; at: number };

type Entry<T> = { date: Date; props: T };

/** How many midnights ahead a write covers. */
const DAYS_AHEAD = 14;
/** A bar's least height, as on Android: 10 of the chart's 36. */
const LEAST_BAR = 10 / 36;

/**
 * The reading to keep. Steps left out haven't been read yet, so the last reading stands and nothing
 * flickers; null means steps are off.
 */
export function mergeSteps(prev: StepsReading | null, week: WidgetData['week'], now: number): StepsReading | null {
  if (!('steps' in week) || week.steps === undefined) return prev;
  if (week.steps === null) return null;
  return { start: week.start, days: week.steps, at: now };
}

/** Adds the widget's key to a link that starts a workout, and leaves any other alone. */
export function withStartKey(url: string, key: string): string {
  if (!/^[^:]+:\/\/start(?=[/?#]|$)/.test(url)) return url;
  return `${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(key)}`;
}

/** Up Next as it should read at `at`: a label like "Today" and a reason only held for the day they were written. */
export function upNextAt(data: WidgetData, at: number, key: string): UpNextProps {
  const { upNext } = data;
  const holds = data.day === startOfDay(at) || upNext.action !== 'Start';
  const label = holds ? upNext.label : upNext.label && 'Up Next';
  const reason = holds ? upNext.reason : null;
  return {
    ...(label ? { label } : {}),
    name: upNext.name,
    ...(upNext.exercises ? { exercises: upNext.exercises } : {}),
    ...(reason ? { reason } : {}),
    action: upNext.action,
    url: withStartKey(upNext.url, key),
    colors: data.colors,
  };
}

const formatSteps = (value: number) => Math.round(value).toLocaleString();

/**
 * This Week as it should read at `at`. A new week starts empty, and the streak ends once a week
 * passes with nothing in it. `last` stays on screen after the timeline ends, so it marks no today.
 */
export function thisWeekAt(data: WidgetData, steps: StepsReading | null, at: number, last: boolean): ThisWeekProps {
  const { week } = data;
  const today = startOfDay(at);
  const monday = startOfWeek(today);
  const index = (new Date(today).getDay() + 6) % 7;
  const current = week.start === monday;
  // The week written was counted, and this one is still under way, as `weekStreak` has it.
  const streak = current || (monday === addDays(week.start, 7) && week.count > 0) ? week.streak : 0;
  const trained = current ? week.days : Array<boolean>(7).fill(false);
  const days = steps?.start === monday ? steps.days : null;
  const most = Math.max(...(days ?? []), week.stepGoal, 1);
  const letters = weekdayNames('narrow');
  const names = weekdayNames('long');

  const done = names.filter((_, i) => trained[i]);
  const walked = names.flatMap((name, i) =>
    days && i <= index && days[i] > 0 ? [`${name} ${formatSteps(days[i])} steps`] : [],
  );
  const label = [done.length ? `Trained ${done.join(', ')}` : 'No workouts this week', ...walked].join('. ');

  return {
    count: current ? week.count : 0,
    streak,
    ...(steps && {
      steps: days && steps.at >= today ? formatSteps(days[index] ?? 0) : '–',
    }),
    bars: days != null,
    days: letters.map((letter, i) => {
      const value = days && i <= index ? (days[i] ?? 0) : 0;
      return {
        letter,
        trained: trained[i] === true,
        today: !last && i === index,
        ...(value > 0 && { bar: Math.max(value / most, LEAST_BAR) }),
      };
    }),
    fill: data.colors.fill,
    label,
  };
}

/** Both widgets' entries: now, then each of the next two weeks' midnights. */
export function widgetTimeline(
  data: WidgetData,
  steps: StepsReading | null,
  now: number,
  key: string,
): { upNext: Entry<UpNextProps>[]; thisWeek: Entry<ThisWeekProps>[] } {
  const today = startOfDay(now);
  const times = [now, ...Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i + 1))];
  return {
    upNext: times.map((at) => ({ date: new Date(at), props: upNextAt(data, at, key) })),
    thisWeek: times.map((at, i) => ({
      date: new Date(at),
      props: thisWeekAt(data, steps, at, i === times.length - 1),
    })),
  };
}
