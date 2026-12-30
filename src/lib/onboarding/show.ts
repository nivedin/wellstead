import { accents, type Accent, type AccentId } from '@/constants/accents';

import { weeklySets } from '../recommend';
import { EACH, markOf, STANDS, told, WEIGHS, type Facts } from './facts';
import { paintOf, type Place, type Shown, type Spot, type Turned } from './pieces';
import { exercisesFor, setsOf } from './plan';
import type { Dial, Ends, Figure, Read, Show } from './run';

/** The first mark on each dial and the last, and every so many of them one's longer. A mark is half a kilogram, a pound, a centimetre or an inch. */
const scales = {
  kg: { least: 2 * WEIGHS.kg.least, most: 2 * WEIGHS.kg.most, long: 2 },
  lb: { ...WEIGHS.lb, long: 5 },
  cm: { ...STANDS.cm, long: 5 },
  ft: { ...STANDS.ft, long: 12 },
};
/** Protein's go once round the ring. */
const PROTEIN = { least: 8, most: 60 };
/** Where a row of a day's goals is full. */
const FULL = { grams: 300, water: 4000, steps: 20000 };

export const endsOf = ({ unit, tall }: Facts): Ends => ({ weight: scales[unit], height: scales[tall], protein: PROTEIN });

/** Where the dials are for what's been told. A weight can lie between two marks, and is written so. A height is written whole. */
export const turnedOf = ({ kg, unit, cm, tall, grams }: Facts): Turned => ({
  weight: markOf.weight(kg, unit),
  height: Math.round(markOf.height(cm, tall)),
  protein: grams / EACH,
  beat: 0,
});

/** A page's number, and what it counts. */
export function figureOf(place: Place, facts: Facts): Figure {
  const { goal, years, gear, days, unit, tall, typed } = facts;
  const says = (text: string | number, beside: string): Figure => ({ dial: null, text: String(text), beside });
  const turns = (dial: Dial, beside: string): Figure => (typed === null ? { dial, text: '', beside } : says(typed || '0', beside));
  switch (place) {
    case 'goal':
      return goal ? says(weeklySets[goal], 'sets per muscle\na week') : says('', '');
    case 'years':
      return years ? says(setsOf[years], 'sets of each\nexercise') : says('', '');
    case 'gear':
      return gear ? says(exercisesFor[gear], 'exercises') : says('', '');
    case 'days':
      return says(days.length, `${days.length === 1 ? 'day' : 'days'}\na week`);
    case 'weight':
      return turns('weight', unit);
    case 'height':
      return turns('height', tall === 'cm' ? 'cm' : '');
    case 'protein':
      return turns('protein', 'g');
    default:
      return says('', '');
  }
}

/** What each page's dial is read in. */
const readOf = (place: Place, { unit, tall }: Facts): Read => (place === 'height' ? tall : place === 'protein' ? 'g' : unit);

/** A page as the animation thread has it: its picture and its number, as it's been told. */
export function showOf(place: Place, facts: Facts, spot: Spot, look: Pick<Shown, 'paint' | 'pages'>): Show {
  const { goal, years, gear, days, touched, today, health, weighed, grams, water, steps, feature, acts, unit, tall } = facts;
  return {
    place,
    spot,
    shown: {
      goal,
      years,
      gear,
      days,
      touched,
      today,
      health,
      shares: [...(weighed ? [grams / FULL.grams] : []), water / FULL.water, steps / FULL.steps],
      tells: told(facts),
      feature,
      acts,
      ...look,
    },
    marks: { weight: scales[unit].long, height: scales[tall].long },
    ends: endsOf(facts),
    figure: figureOf(place, facts),
    read: readOf(place, facts),
  };
}

/** An accent, as the pieces are painted in it. */
export function paints(id: AccentId) {
  const { gradient, blends }: Accent = accents[id];
  return paintOf({ ...gradient, blends });
}
