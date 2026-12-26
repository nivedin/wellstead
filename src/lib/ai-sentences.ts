import type { Equipment, TrainingGoal } from '../db/enums';

import { setRange, type Experience } from './ai-protocol';
import { weekdayName } from './days';
import { muscleLabel } from './labels';
import type { WeekReview } from './review';

/** A piece of a sentence on Claude's card: the facts are `strong`. */
export type Part = { text: string; strong?: boolean };

const goalWord: Record<TrainingGoal, string> = { muscle: 'muscle-building', strength: 'strength', lean: 'fat-loss', fitness: 'fitness' };

const numberWord = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];

const lifter: Record<Experience, [string, string]> = {
  beginner: ['a ', 'beginner'],
  intermediate: ['an ', 'intermediate lifter'],
  advanced: ['an ', 'advanced lifter'],
};

const equipmentWords: Record<Equipment, string> = {
  barbell: 'a barbell',
  dumbbell: 'dumbbells',
  machine: 'machines',
  cable: 'cables',
  kettlebell: 'kettlebells',
  bodyweight: 'bodyweight',
  band: 'bands',
  other: 'other equipment',
};

/** "a, b and c", each strong. */
function list(items: string[]): Part[] {
  return items.flatMap((text, i) => [
    ...(i === 0 ? [] : [{ text: i === items.length - 1 ? ' and ' : ', ' }]),
    { text, strong: true },
  ]);
}

/** What Build My Program was asked, as one sentence: "A strength program, four days a week, for an intermediate lifter with…". */
export function programSentence(
  goal: TrainingGoal,
  days: number,
  experience: Experience,
  equipment: Equipment[],
): Part[] {
  const [article, who] = lifter[experience];
  const kit = equipments(equipment);
  return [
    { text: 'A ' },
    { text: goalWord[goal], strong: true },
    { text: ' program, ' },
    { text: `${numberWord[days] ?? days} days`, strong: true },
    { text: ' a week, for ' + article },
    { text: who, strong: true },
    ...(kit.length === 0
      ? []
      : kit.length === everything.length
        ? [{ text: ' with ' }, { text: 'a full gym', strong: true }]
        : [{ text: ' with ' }, ...list(kit)]),
    { text: '.' },
  ];
}

/** All the equipment there is to pick, "other" aside. */
const everything = (Object.keys(equipmentWords) as Equipment[]).filter((e) => e !== 'other');

/** Equipment in the order it's listed, "other" left out as it says nothing. */
const equipments = (chosen: Equipment[]) =>
  (Object.keys(equipmentWords) as Equipment[])
    .filter((e) => e !== 'other' && chosen.includes(e))
    .map((e) => equipmentWords[e]);

const sets = (n: number) => `${n} ${n === 1 ? 'set' : 'sets'}`;

/**
 * The week a review looks at, as short sentences: how much was done, then each muscle out of range, each
 * stalled lift and each missed day. At most `most` of them.
 */
export function weekSentences(week: WeekReview, most = 5): Part[][] {
  const { request } = week;
  const [low, high] = setRange[request.goal];
  const lines: Part[][] = [];
  if (week.workouts !== undefined && week.sets !== undefined) {
    lines.push([
      { text: `${week.workouts} ${week.workouts === 1 ? 'workout' : 'workouts'}`, strong: true },
      { text: `, ${week.sets} working ${week.sets === 1 ? 'set' : 'sets'}.` },
    ]);
  }
  for (const m of request.muscles) {
    if (!week.off.includes(m.muscle)) continue;
    lines.push([
      { text: muscleLabel[m.muscle], strong: true },
      { text: ' got ' },
      { text: sets(m.done), strong: true },
      { text: m.done < low ? `, short of ${low}.` : `, past ${high}.` },
    ]);
  }
  for (const stall of request.stalls) {
    lines.push([
      { text: request.exercises[stall.exercise].name, strong: true },
      { text: ' hasn’t passed ' },
      { text: `${Math.max(...stall.bests)} ${request.unit}`, strong: true },
      // A stall is no new best in the last three sessions.
      { text: ' in three sessions.' },
    ]);
  }
  for (const day of request.missed) {
    lines.push([{ text: weekdayName(day, 'long'), strong: true }, { text: ' was missed two weeks running.' }]);
  }
  return lines.slice(0, most);
}

/** The week's facts in a few words each, for the paywall: what's off, stalled and missed. */
export function weekFacts(week: WeekReview, most = 3): string[] {
  const { request } = week;
  const [low, high] = setRange[request.goal];
  const facts: string[] = [];
  for (const m of request.muscles) {
    if (week.off.includes(m.muscle)) facts.push(`${muscleLabel[m.muscle]} · ${m.done} of ${low}–${high}`);
  }
  for (const stall of request.stalls) facts.push(`${request.exercises[stall.exercise].name} stalled`);
  for (const day of request.missed) facts.push(`${weekdayName(day, 'long')} missed`);
  return facts.slice(0, most);
}
