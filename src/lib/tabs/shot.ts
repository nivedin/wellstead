import { glowOf, legs, type Figure, type Glow } from '../one/scenes';
import type { Hero } from '../use-today';
import type { Load } from './name';
import { underOf, workGlow, type Under } from './under';

/** What stands on Today's stage. */
export type Shot =
  | { kind: 'under'; view: Under; glow: Glow; load: Load; name: string }
  | { kind: 'run'; view: Under; glow: Glow; startedAt: number }
  | { kind: 'done'; figure: Figure; glow: Glow; figures: string; word: string }
  | { kind: 'rest'; glow: Glow };

/** The picture for what Today says. */
export function shotOf(hero: Hero): Shot {
  if (hero.state === 'rest') return { kind: 'rest', glow: glowOf(hero.worked) };
  const view = underOf(hero.worked);
  const glow = workGlow(hero.worked, hero.exercises);
  if (hero.state === 'progress') return { kind: 'run', view, glow, startedAt: hero.startedAt };
  if (hero.state === 'done') {
    // The bar's put down: they stand as they do at the end of One at a Time, whole after a day for the legs.
    const behind = view === 'back' || view === 'wholeback';
    const low = hero.worked.length > 0 && legs.includes(hero.worked[0].muscle);
    return { kind: 'done', figure: low ? (behind ? 'legsback' : 'legs') : behind ? 'back' : 'front', glow, ...hero.total };
  }
  // Nothing's on the bar yet for a first workout, or one with nothing in it; and little after a break.
  const load = hero.state === 'first' || hero.exercises.length === 0 ? 'bare' : hero.state === 'back' ? 'light' : 'loaded';
  return { kind: 'under', view, glow, load, name: hero.name };
}
