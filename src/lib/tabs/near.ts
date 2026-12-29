import { bodyMuscles, facingOf, type BodyMuscle, type WorkedMuscle } from '../muscle-progress';
import { glowOf, legs, type Glow } from '../one/scenes';
import type { Hero } from '../use-today';
import { partOf, workGlow } from './under';

/** The part of the body Today shows, near. `whole` is most of it, for a workout that's for all of it, or for none. */
export type Near = 'chest' | 'back' | 'arm' | 'core' | 'legs' | 'legsback' | 'calves' | 'whole' | 'wholeback';
/** The ones seen from behind. */
export const behind: readonly Near[] = ['back', 'legsback', 'calves', 'wholeback'];

/**
 * The picture each muscle is seen best in, and what a set of it says for that one. Every press and row works an arm
 * too, so on a day for the chest or the back the arms have the most sets, and still aren't what it's for.
 */
const seenIn: Record<BodyMuscle, readonly [near: Near, says: number]> = {
  chest: ['chest', 3.5],
  back: ['back', 4],
  shoulders: ['arm', 1],
  biceps: ['arm', 1],
  triceps: ['arm', 1],
  forearms: ['arm', 1],
  abs: ['core', 1.5],
  quads: ['legs', 2],
  adductors: ['legs', 2],
  hamstrings: ['legsback', 1],
  glutes: ['legsback', 1],
  calves: ['calves', 1],
};
/** The whole body is seen from the front, unless this much more of its work is behind. */
const BEHIND = 1.25;

/** Which picture shows best what's worked. */
export function nearOf(worked: WorkedMuscle[]): Near {
  const part = partOf(worked);
  if (worked.length === 0 || part === 'whole') {
    const sets = (side: number) => worked.reduce((sum, w) => sum + (facingOf(w.muscle) === side ? w.sets : 0), 0);
    return sets(Math.PI) > BEHIND * sets(0) ? 'wholeback' : 'whole';
  }
  const said = new Map<Near, number>();
  for (const muscle of bodyMuscles) {
    if (legs.includes(muscle) !== (part === 'legs')) continue;
    const [near, says] = seenIn[muscle];
    said.set(near, (said.get(near) ?? 0) + says * (worked.find((w) => w.muscle === muscle)?.sets ?? 0));
  }
  return [...said].reduce((best, next) => (next[1] > best[1] ? next : best))[0];
}

/** What there is to light the body with: plain light, less of it round a muscle at work, or a rest day's, cold. */
export type Air = 'plain' | 'dim' | 'cold';
/** The body as Today has it: which part, how much each muscle shows of its light, flaring past 1, and what's round it. */
export type Lit = { near: Near; glow: Glow; air: Air };

/** What stands over it in giant letters: a name, a day off, what a finished workout came to, or a running one's clock. */
export type Big = { kind: 'name' | 'rest' | 'total'; text: string } | { kind: 'clock'; startedAt: number };

export function bigOf(hero: Hero): Big {
  if (hero.state === 'progress') return { kind: 'clock', startedAt: hero.startedAt };
  if (hero.state === 'done') return { kind: 'total', text: `${hero.total.figures} ${hero.total.word}` };
  if (hero.state === 'rest') return { kind: 'rest', text: 'Rest Day' };
  return { kind: 'name', text: hero.name };
}

/** How much of their light muscles show, against a workout that's waiting: before any of their sets is done and after all are, once it's finished, and on a rest day. */
const WAITING = 0.3;
const WORKED = 1.25;
const FINISHED = 1.5;
const RESTING = 0.6;

/** The body for what Today says. While a workout runs each muscle comes up as its own sets are done. */
export function litOf(hero: Hero): Lit {
  const near = nearOf(hero.worked);
  if (hero.state === 'rest') return { near, glow: glowOf(hero.worked).map((v) => v * RESTING), air: 'cold' };
  const glow = workGlow(hero.worked, hero.exercises);
  if (hero.state === 'done') return { near, glow: glow.map((v) => v * FINISHED), air: 'plain' };
  if (hero.state !== 'progress') return { near, glow, air: 'plain' };
  const sets = (work: WorkedMuscle[], muscle: BodyMuscle) => work.find((w) => w.muscle === muscle)?.sets ?? 0;
  const share = (muscle: BodyMuscle) => {
    const all = sets(hero.worked, muscle);
    return all > 0 ? Math.min(1, sets(hero.done, muscle) / all) : hero.share;
  };
  return { near, glow: glow.map((v, i) => v * (WAITING + (WORKED - WAITING) * share(bodyMuscles[i]))), air: 'dim' };
}
