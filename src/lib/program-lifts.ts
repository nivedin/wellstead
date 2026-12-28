import { trainingGoals, type Equipment, type TrainingGoal, type Unit } from '@/db/types';

import type { Experience } from './ai-protocol';
import type { Vec3 } from './motion/clips';

/** What the lifter of Build My Program does: a lift for each goal, with each thing there is to train with. */

/** Everything but "Other", which could be anything. */
export type Gear = Exclude<Equipment, 'other'>;

export type Lift = {
  /** One of the library's, that has a clip. */
  name: string;
  /** From the lifter towards the camera: all are seen from the side the goals' names are on, so they face them. */
  from: Vec3;
  /** Up close, their legs out of the picture. */
  upper?: boolean;
  /** A bar that's loaded like a deadlift's, not like a row's. */
  heavy?: boolean;
};

const swing: Lift = { name: 'Kettlebell Swing', from: [1.35, -1.4, 0.3], upper: true };
/** For the goals whose other lifts are mostly seen from the front. */
const swingBehind: Lift = { ...swing, from: [1.45, 1.25, 0.3] };
const pullApart: Lift = { name: 'Band Pull-Apart', from: [1.0, -1.6, 0.3], upper: true };

/** Each goal's own, in the order they go through them. */
const rounds: Record<TrainingGoal, readonly (readonly [Gear, Lift])[]> = {
  muscle: [
    ['dumbbell', { name: 'Bicep Curl (Dumbbell)', from: [1.0, -1.6, 0.3], upper: true }],
    ['barbell', { name: 'Bent-Over Row (Barbell)', from: [1.4, 1.5, 0.4], upper: true }],
    ['cable', { name: 'Cable Fly', from: [0.8, -1.7, 0.3], upper: true }],
    ['machine', { name: 'Leg Extension (Machine)', from: [1.5, -1.35, 0.4] }],
    ['bodyweight', { name: 'Chest Dip', from: [1.0, -1.6, 0.25], upper: true }],
    ['kettlebell', swing],
    ['band', pullApart],
  ],
  strength: [
    ['barbell', { name: 'Deadlift (Barbell)', from: [1.8, -1.25, 0.45], heavy: true }],
    ['bodyweight', { name: 'Pull-Up', from: [1.75, 1.0, 0.12], upper: true }],
    ['dumbbell', { name: 'Romanian Deadlift (Dumbbell)', from: [1.7, 1.2, 0.35] }],
    ['cable', { name: 'Seated Cable Row', from: [1.5, 1.4, 0.4], upper: true }],
    ['machine', { name: 'Leg Press (Machine)', from: [1.7, 0.6, 0.6] }],
    ['kettlebell', swingBehind],
    ['band', pullApart],
  ],
  lean: [
    ['kettlebell', swing],
    ['dumbbell', { name: 'Lunge (Dumbbell)', from: [1.4, -1.3, 0.3] }],
    ['cable', { name: 'Rope Pushdown (Cable)', from: [1.3, -1.5, 0.3], upper: true }],
    ['barbell', { name: 'Front Squat (Barbell)', from: [1.8, -1.25, 0.4] }],
    ['machine', { name: 'Seated Row (Machine)', from: [1.5, -1.3, 0.35], upper: true }],
    ['bodyweight', { name: 'Air Squat', from: [1.4, -1.4, 0.3] }],
    ['band', pullApart],
  ],
  fitness: [
    ['bodyweight', { name: 'Push-Up', from: [1.4, -1.5, 0.55] }],
    ['dumbbell', { name: 'Front Raise (Dumbbell)', from: [1.55, -1.2, 0.25], upper: true }],
    ['machine', { name: 'Lat Pulldown (Machine)', from: [1.7, 1.0, 0.3], upper: true }],
    ['barbell', { name: 'Upright Row (Barbell)', from: [1.95, -1.0, 0.35], upper: true }],
    ['cable', { name: 'Face Pull (Cable)', from: [1.55, 1.05, 0.35], upper: true }],
    ['kettlebell', swingBehind],
    ['band', pullApart],
  ],
};

/** What they go through for a goal, of what there is to train with. */
export const roundOf = (goal: TrainingGoal, equipment: readonly Equipment[]): Gear[] =>
  rounds[goal].flatMap(([gear]) => (equipment.includes(gear) ? [gear] : []));

/** What comes after `gear` in that, round and round. Null with nothing there. */
export function nextGear(goal: TrainingGoal, equipment: readonly Equipment[], gear: Gear | null): Gear | null {
  const round = roundOf(goal, equipment);
  const order = rounds[goal].map(([own]) => own);
  const from = gear === null ? -1 : order.indexOf(gear);
  return round.find((own) => order.indexOf(own) > from) ?? round[0] ?? null;
}

/** What shows how much they lift. */
const weighed: readonly Gear[] = ['barbell', 'dumbbell', 'kettlebell'];
/** What they have, if that shows how much they lift, or the first there is that does; or what they have after all. */
export const weighedGear = (equipment: readonly Equipment[], gear: Gear | null): Gear | null =>
  gear && weighed.includes(gear) ? gear : (weighed.find((own) => equipment.includes(own)) ?? gear);

/** The goal's lift with that, or with nothing in their hands. */
export const liftFor = (goal: TrainingGoal, gear: Gear | null): Lift =>
  rounds[goal].find(([own]) => own === (gear ?? 'bodyweight'))![1];

/** All a tap may have them do next: this goal's lifts, and each other goal's first. */
export const aheadOf = (goal: TrainingGoal): (readonly [Gear, Lift])[] => [
  ...rounds[goal],
  ...trainingGoals.flatMap((other) => (other === goal ? [] : [rounds[other][0]])),
];

/** What's on each side of a bar for someone who has trained so long. */
const PLATES: Record<Unit, Record<'light' | 'heavy', Record<Experience, number[]>>> = {
  kg: {
    light: { beginner: [5], intermediate: [10], advanced: [15] },
    heavy: { beginner: [10], intermediate: [20], advanced: [20, 20] },
  },
  lb: {
    light: { beginner: [10], intermediate: [25], advanced: [35] },
    heavy: { beginner: [25], intermediate: [45], advanced: [45, 45] },
  },
};
const NONE: number[] = [];
export const platesFor = (gear: Gear | null, { heavy }: Lift, experience: Experience, unit: Unit): number[] =>
  gear === 'barbell' ? PLATES[unit][heavy ? 'heavy' : 'light'][experience] : NONE;

/** How large a dumbbell or a kettlebell is for them, 1 being its own size. Nothing else is heavier for being larger. */
const HEFT: Record<Experience, number> = { beginner: 0.82, intermediate: 1, advanced: 1.2 };
export const heftFor = (gear: Gear | null, experience: Experience): number =>
  gear === 'dumbbell' || gear === 'kettlebell' ? HEFT[experience] : 1;
