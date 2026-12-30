import type { AccentId } from '@/constants/accents';
import type { TrainingGoal, Unit } from '@/db/enums';
import type { Settings } from '@/db/settings';

import type { AiKind } from '../plus-protocol';
import { plusFeatures } from '../plus-words';
import { PROTEIN_GOAL, proteinSum } from '../protein';
import { parseReminderTime, reminderSetting, type ReminderTime } from '../reminder-times';
import { fromDisplayWeight, toDisplayWeight } from '../units';
import { daysFor, kindFor, kindsWith, weekFor, type Answers, type Gear, type Kind, type Tells, type Years } from './plan';
import type { Known, Step } from './steps';

/** Everything the pages have been told so far, or start from. */
export type Facts = {
  name: string;
  /** The name an account gave, which goes with it: nobody typed it here. */
  gave: string;
  /** They're signed in, and the account said who they are. */
  signed: boolean;
  named: boolean;
  goal: TrainingGoal | null;
  years: Years | null;
  gear: Gear | null;
  /** The days they train, 0 for Monday; whether they chose them; what each has, once they've chosen that; the one touched last, and today. */
  days: readonly number[];
  chosen: boolean;
  week: readonly (Kind | null)[] | null;
  touched: number;
  today: number;
  /** Health may be read and saved to; and what it says they weigh and how tall they are, till that's been put on the dials. */
  health: boolean;
  said: Body;
  /** What the dials are on, and whether that's an answer yet; and whether the weight is as Health has it. */
  kg: number;
  weighed: boolean;
  known: boolean;
  unit: Unit;
  cm: number;
  measured: boolean;
  tall: 'cm' | 'ft';
  /** A day's protein, and what it was worked out from: anything else, and it's worked out again. */
  grams: number;
  worked: string;
  /** A day's water in ml, and its steps. */
  water: number;
  steps: number;
  /** Which of the messages they want: a rest's end, tomorrow's workout and the question about protein; and when the last two come. */
  tells: readonly boolean[];
  times: readonly [tomorrow: ReminderTime, protein: ReminderTime];
  /** Whether the phone lets them come: null till it's been asked. */
  allowed: boolean | null;
  accent: AccentId;
  /** Which of Plus's features is shown, and whether it has done what it does yet. */
  feature: AiKind;
  acts: boolean;
  /** Their account has Plus already, or they've bought it here. */
  plus: 'has' | 'bought' | null;
  /** What's being typed in place of what's turned. */
  typed: string | null;
};

/** What Health has of someone's body. */
export type Body = { kg: number | null; cm: number | null };

/** Where the dials start, and when the messages come till they're given another time. */
const START = { kg: 70, cm: 175 };
/** What a weight can be in each unit, and how tall anyone is in centimetres: what the dials go to. */
export const WEIGHS = { kg: { least: 20, most: 300 }, lb: { least: 44, most: 660 } };
export const STANDS = { cm: { least: 130, most: 215 }, ft: { least: 51, most: 85 } };
const NIGHT: [ReminderTime, ReminderTime] = [
  { hour: 21, minute: 0 },
  { hour: 21, minute: 30 },
];

export const newFacts = (settings: Settings, today: number, signed = false): Facts => ({
  name: settings.name,
  gave: '',
  signed,
  named: signed && settings.name !== '',
  goal: null,
  years: null,
  gear: null,
  days: daysFor({ days: null, years: null }),
  chosen: false,
  week: null,
  touched: today,
  today,
  health: false,
  said: { kg: null, cm: null },
  kg: START.kg,
  weighed: false,
  known: false,
  unit: settings.unit,
  cm: START.cm,
  measured: false,
  tall: settings.unit === 'lb' ? 'ft' : 'cm',
  grams: 0,
  worked: '',
  water: settings.water_goal_ml,
  steps: settings.step_goal,
  tells: [true, true, true],
  times: [parseReminderTime(settings.evening_reminder) ?? NIGHT[0], parseReminderTime(settings.protein_reminder) ?? NIGHT[1]],
  allowed: null,
  accent: settings.accent,
  feature: plusFeatures[0].kind,
  acts: false,
  plus: null,
  typed: null,
});

/** What a page needs worked out from the ones before it, as it's opened. `goal` is theirs where they haven't said; `still`, nothing's to move by itself. */
export function opened(to: Step, facts: Facts, goal: TrainingGoal, still = false): Facts {
  if (to === 'days') {
    const { today, years, chosen } = facts;
    const days = chosen ? facts.days : daysFor({ days: null, years });
    // The first they'll train.
    return { ...facts, days, touched: days.find((day) => day >= today) ?? days[0] };
  }
  if ((to === 'protein' || to === 'daily') && facts.weighed) {
    const { kg, cm, measured } = facts;
    const [their, tall] = [facts.goal ?? goal, measured ? cm : null];
    const worked = `${their} ${kg} ${tall}`;
    return worked === facts.worked ? facts : { ...facts, worked, grams: proteinSum(their, kg, tall).grams };
  }
  if (to === 'plus') return { ...facts, feature: plusFeatures[0].kind, acts: still };
  const { said } = facts;
  if (to === 'weight' && said.kg !== null) return { ...facts, kg: said.kg, weighed: true, known: true, said: { ...said, kg: null } };
  if (to === 'height' && said.cm !== null) return { ...facts, cm: said.cm, measured: true, said: { ...said, cm: null } };
  return facts;
}

/** What each day has as things stand, from Monday: null for rest. */
export const shownWeek = (facts: Facts) => weekFor(facts, (facts.today + 1) % 7);

/** What decides which pages there are for them, on a phone that keeps health data, can sign in and has Plus to sell, or hasn't. */
export const knownOf = (
  { weighed, signed, named, plus }: Facts,
  phone: { healthy: boolean; signsIn: boolean; sells: boolean },
): Known => ({
  healthy: phone.healthy,
  weighed,
  saved: signed || !phone.signsIn,
  // It's kept with an account.
  sells: phone.sells && (signed || phone.signsIn) && plus === null,
  bought: plus === 'bought',
  named,
});

/** What Health says of them, where it can be so. */
export function bodyOf({ kg, cm }: Body): Body {
  const within = (value: number | null, { least, most }: { least: number; most: number }) =>
    value !== null && value >= least && value <= most ? value : null;
  return { kg: within(kg, WEIGHS.kg), cm: within(cm, STANDS.cm) };
}

/** The days with this one turned on or off. There's always one to train on. */
export function turnDay(facts: Facts, day: number): Partial<Facts> {
  const { gear, days, week } = facts;
  const others = days.filter((other) => other !== day);
  if (others.length === 0) return { touched: day };
  if (others.length < days.length) return { days: others, chosen: true, touched: day };
  return {
    days: [...days, day].sort((a, b) => a - b),
    chosen: true,
    // In a week they've chosen it's what it was before, or what suits it.
    week: week && week.map((on, i) => (i === day ? (on ?? kindFor({ gear, days, week }, day)) : on)),
    touched: day,
  };
}

/** A day that's tapped: another they train on is only looked at, and a rest day or the one they're on is turned. */
export const tapDay = (facts: Facts, day: number): Partial<Facts> =>
  day !== facts.touched && facts.days.includes(day) ? { touched: day } : turnDay(facts, day);

/** What a day can be, null for rest: not the only one they train on. */
export const choicesFor = ({ gear, days }: Facts, day: number): (Kind | null)[] =>
  days.length === 1 && days[0] === day ? kindsWith(gear) : [null, ...kindsWith(gear)];

/** A day given a workout, or rest. From the first workout they choose, nothing else in the week changes with it. */
export function giveDay(facts: Facts, day: number, kind: Kind | null): Partial<Facts> {
  const { days, week } = facts;
  const shown = shownWeek(facts);
  if (shown[day] === kind) return { touched: day };
  if (kind === null) return turnDay(facts, day);
  return {
    days: days.includes(day) ? days : [...days, day].sort((a, b) => a - b),
    chosen: true,
    week: (week ?? shown).map((on, i) => (i === day ? kind : on)),
    touched: day,
  };
}

/**
 * Which of the messages there are, and are on: without a day's protein there's nothing to ask about it, and none is on
 * once the phone has said no.
 */
export const told = ({ tells, weighed, allowed }: Pick<Facts, 'tells' | 'weighed' | 'allowed'>) =>
  (weighed ? tells : tells.slice(0, 2)).map((on) => on && allowed !== false);

/** One of them turned on or off. Where the phone said no it's only this one that's wanted, and the phone is asked again. */
export const turnTell = ({ tells, allowed }: Facts, which: number, on: boolean): Partial<Facts> =>
  allowed === false ? { tells: tells.map((_, i) => i === which), allowed: null } : { tells: tells.map((is, i) => (i === which ? on : is)) };

/** What becomes of the messages: null leaves them as they are, where they said not now. */
function tellsOf(facts: Facts): Tells | null {
  // Those at a time stay off where the phone said no, and a rest's end is as they left it, for if it's allowed after all.
  if (facts.allowed === false) return { rest: facts.tells[0], tomorrow: '', protein: '' };
  const wants = told(facts);
  if (wants.some(Boolean) && !facts.allowed) return null;
  const [tomorrow, protein] = facts.times.map(reminderSetting);
  return { rest: wants[0], tomorrow: wants[1] ? tomorrow : '', protein: wants[2] ? protein : '' };
}

/** What's kept of it all: what was skipped is null. */
export function answersOf(facts: Facts): Answers {
  const { name, goal, years, gear, days, chosen, week, kg, weighed, known, cm, measured, grams } = facts;
  return {
    name,
    goal,
    years,
    gear,
    days: chosen ? [...days] : null,
    week,
    kg: weighed ? kg : null,
    known: weighed && known,
    cm: measured ? cm : null,
    grams: weighed ? grams : null,
    tells: tellsOf(facts),
  };
}

/** What the main button says, more quietly after that what it's about, whether it's the quiet one, and what the other beside it does, if there's one. */
export type Says = { title: string; detail?: string; quiet?: boolean; other?: string };

/** Null where a page has buttons of its own for it. `brings`, there's a file of workouts from another app. */
export function saysOf(at: Step, facts: Facts, brings = false): Says | null {
  const on: Says = { title: 'Continue' };
  const answered = (is: boolean): Says => (is ? on : { title: 'Skip', quiet: true });
  if (facts.typed !== null) return { title: 'Done' };
  switch (at) {
    case 'welcome':
      return { title: 'Get Started' };
    case 'goal':
    case 'gear':
      return answered(facts[at] !== null);
    case 'years':
      return answered(facts.years !== null || brings);
    case 'health':
      return facts.health ? on : { title: 'Connect', other: 'Not Now' };
    case 'weight':
      return answered(facts.weighed);
    case 'height':
      return answered(facts.measured);
    case 'tells':
      return told(facts).some(Boolean) && facts.allowed === null ? { title: 'Turn On', other: 'Not Now' } : on;
    // What stands there is a way to sign in, or to buy.
    case 'signin':
    case 'save':
    case 'plus':
      return null;
    case 'back':
      return { title: 'Restore', other: 'Start Fresh' };
    case 'name':
      return answered(facts.name.trim() !== '');
    case 'today':
      return { title: 'Start' };
    default:
      return on;
  }
}

/** A finger can take them on from here: nothing's asked of the phone or of an account first, and nothing's typed. */
export const passes = (at: Step, facts: Facts) =>
  !['welcome', 'signin', 'health', 'tells', 'save', 'back', 'name', 'today'].includes(at) && facts.typed === null;

const INCH = 2.54;

/** The mark a weight or a height is at, between two if it is, and what a mark stands for: half a kilogram, a pound, a centimetre or an inch. */
export const markOf = {
  weight: (kg: number, unit: Unit) => (unit === 'kg' ? kg * 2 : toDisplayWeight(kg, 'lb')),
  height: (cm: number, tall: Facts['tall']) => (tall === 'cm' ? cm : cm / INCH),
};
export const valueOf = {
  weight: (mark: number, unit: Unit) => (unit === 'kg' ? mark / 2 : fromDisplayWeight(mark, 'lb')),
  height: (mark: number, tall: Facts['tall']) => (tall === 'cm' ? mark : mark * INCH),
};

/** Protein's marks are five grams each. */
export const EACH = 5;

/** What a dial turned by hand says: the weight isn't Health's any more. */
export function turnedTo(dial: 'weight' | 'height' | 'protein', mark: number, { unit, tall }: Facts): Partial<Facts> {
  if (dial === 'weight') return { kg: valueOf.weight(mark, unit), weighed: true, known: false };
  if (dial === 'height') return { cm: valueOf.height(mark, tall), measured: true };
  return { grams: mark * EACH };
}

/** What's typed in its place says: a weight in their unit, or grams. Nothing yet, or nothing at all, and it's as it was. */
export function typedTo(dial: 'weight' | 'protein', typed: string, { unit }: Facts): Partial<Facts> {
  const value = Number(typed);
  if (!value) return { typed };
  const { least, most } = dial === 'weight' ? WEIGHS[unit] : PROTEIN_GOAL;
  const within = Math.min(most, Math.max(least, value));
  return dial === 'weight' ? { typed, kg: fromDisplayWeight(within, unit), weighed: true, known: false } : { typed, grams: Math.round(within) };
}

/** Another unit for the weight, and for the height till there's one. What's not been said yet stays on a whole mark. */
export function inUnit(unit: Unit, facts: Facts): Partial<Facts> {
  const tall = facts.measured ? facts.tall : unit === 'lb' ? 'ft' : 'cm';
  const kg = facts.weighed ? facts.kg : valueOf.weight(Math.round(markOf.weight(facts.kg, unit)), unit);
  return { unit, kg, ...inTall(tall, facts) };
}
export function inTall(tall: Facts['tall'], { cm, measured }: Facts): Partial<Facts> {
  return { tall, cm: measured ? cm : valueOf.height(Math.round(markOf.height(cm, tall)), tall) };
}
