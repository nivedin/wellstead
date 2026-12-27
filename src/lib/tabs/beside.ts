import type { BodyMuscle, WorkedMuscle } from '../muscle-progress';

/** Where a muscle's middle is on the whole body, in points from the top of its view, and from where it's seen. */
const places: Record<BodyMuscle, { at: number; from: 'front' | 'back' | 'both' }> = {
  shoulders: { at: 131, from: 'both' },
  chest: { at: 141, from: 'front' },
  back: { at: 165, from: 'back' },
  biceps: { at: 189, from: 'front' },
  triceps: { at: 190, from: 'both' },
  abs: { at: 232, from: 'front' },
  forearms: { at: 254, from: 'both' },
  glutes: { at: 300, from: 'back' },
  adductors: { at: 330, from: 'front' },
  quads: { at: 395, from: 'front' },
  hamstrings: { at: 414, from: 'back' },
  calves: { at: 503, from: 'back' },
};

export const isSeen = (muscle: BodyMuscle, behind: boolean) =>
  places[muscle].from === 'both' || (places[muscle].from === 'back') === behind;

export type Beside = WorkedMuscle & { side: 'left' | 'right'; at: number };

/**
 * What's said of each muscle beside the body, as near its height as there's room for: one side or the other, whichever
 * has it nearer, and those on a side at least `apart` from each other. From the top down.
 */
export function besideBody(worked: WorkedMuscle[], apart: number): Beside[] {
  const ends = { left: -Infinity, right: -Infinity };
  return [...worked]
    .sort((a, b) => places[a.muscle].at - places[b.muscle].at || b.sets - a.sets)
    .map((one) => {
      const { at } = places[one.muscle];
      const on = (side: 'left' | 'right') => Math.max(at, ends[side] + apart);
      const side = on('left') <= on('right') ? 'left' : 'right';
      ends[side] = on(side);
      return { ...one, side, at: ends[side] };
    });
}
