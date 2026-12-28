import { accents, type AccentId } from '@/constants/accents';

import { recolored } from './one/recolor';
import type { Drawn, Lift, Plate, Shown } from './shown';

/**
 * What the Home Screen's and Lock Screen's widgets show, written by the app and drawn by the phone: they can't read the
 * database, and stay up with the app shut. `Home.swift` in `targets/widgets/Core` and `Home.kt` in `modules/home-widgets`
 * read this and must match it.
 *
 * A workout under way is in the plan of its card, which goes on by itself, so none of this is about one.
 */
export type WidgetData = {
  /** One for each day from the one it was written on. A widget draws the one it is; past the last it's only a way in. */
  days: WidgetDay<Drawn>[];
  /** Of the first of those days, as are `water`'s. */
  protein: { goal: number; grams: number; usual: number };
  /** In the unit it's shown in. */
  water: { goal: number; amount: number; glass: number; unit: string };
  /** Each day's of the week that began at `start`, as read on the day `on`. Null with steps off, left out until they're known. */
  steps?: { start: number; days: number[]; on: number; goal: number } | null;
  looks: { dark: WidgetLook; light: WidgetLook };
  /** Someone standing, plain and lit, for as far as the day's protein has got. */
  figure: { plain: string; lit: string };
  /** A day's plate, by what it's for, and with its rim lit. */
  plates: Record<Plate, string> & { today: Record<Plate, string> };
};

/** The accent's own shades, as "#RRGGBB". */
export type WidgetLook = { accent: string; hot: string; pool: string };

/** A day as the widgets tell it. `P` is what a picture is: as it's to be drawn, or once it is. */
export type WidgetDay<P = Shown> = { day: number; today: TodayFace<P>; week: WeekFace<P>; streak: StreakFace<P> };

export type TodayFace<P = Shown> = {
  /** When it's for, "Today", and with how long it took last time: "Today · 46 min". */
  when: string;
  label: string;
  name: string;
  /** Under it: "Bench Press, Shoulder Press +3", or "Push Day on Friday" for a rest day. */
  line?: string;
  /** What's been done today. */
  done?: { name: string; took: string };
  /** What Start opens: only on the day's own workout. */
  start?: string;
  /** Beside Start, or at the foot of a rest day: "Tomorrow", "Pull Day". */
  then?: { label: string; name: string };
  /** Each lift and what it asks: on a rest day, the next workout's. */
  lifts: Lift[];
  picture: P;
  /** The same as iOS shows the Lock Screen. A rest day has none there. */
  grey?: P;
};

export type WeekFace<P = Shown> = {
  start: number;
  /** Days trained, and planned: 0 without a plan. */
  count: number;
  of: number;
  /** Monday first. */
  days: { plate: Plate; faint: boolean; name: string }[];
  today: number;
  /** The next to train on this week, or -1. */
  next: number;
  /** What that one's for. */
  picture: P;
};

export type StreakFace<P = Shown> = { number: number; unit: string; line: string; whole: boolean; picture: P };

/** Every picture a day has. */
export const picturesOf = ({ today, week, streak }: WidgetDay): Shown[] => [
  today.picture,
  ...greyOf(today.picture),
  week.picture,
  streak.picture,
];

/** The Lock Screen's own of a body. */
const greyOf = (picture: Shown): Shown[] => (picture.of === 'body' ? [{ ...picture, of: 'grey' }] : []);

/** A day with its pictures drawn. */
export function drawnDay({ day, today, week, streak }: WidgetDay, picture: (shown: Shown) => Drawn): WidgetDay<Drawn> {
  return {
    day,
    today: { ...today, picture: picture(today.picture), grey: greyOf(today.picture).map(picture)[0] },
    week: { ...week, picture: picture(week.picture) },
    streak: { ...streak, picture: picture(streak.picture) },
  };
}

/** The pictures of every day. */
export const always: Shown[] = [
  { of: 'stand', lit: false },
  { of: 'stand', lit: true },
  ...(['done', 'open', 'rest'] as const).flatMap((plate): Shown[] => [false, true].map((today) => ({ of: 'day', plate, today }))),
];

export const widgetLooks = (accent: AccentId): WidgetData['looks'] => ({
  dark: { accent: accents[accent].dark, hot: recolored('#FF3D6E', accent), pool: recolored('#78545C', accent) },
  light: { accent: accents[accent].light, hot: recolored('#C2224F', accent), pool: '#FFFFFF' },
});

/** Why a workout's next, in two short lines: "Quads" and "4 of 12 sets", "Chest and Triceps" and "Recovered". */
export function whyNext(reason: string | undefined): { label: string; name: string } | undefined {
  const [, label, name] = /^(.+?) (still recovering|recovered|\d+ of \d+ sets)( this week)?$/.exec(reason ?? '') ?? [];
  return label ? { label, name: name[0].toUpperCase() + name.slice(1) } : undefined;
}

/** "46 min", and for one that took longer than most "1 h 25". */
export function widgetMinutes(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 100 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}
