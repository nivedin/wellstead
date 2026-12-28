import type { ClipView, Pose, Vec3 } from '../pose';

/** Standing on the floor: where the root sits for the rig's own height. */
export { STANDING } from '../pose';
/** On its back along a bench, head towards +Y. */
export const ON_BENCH = { rootAt: [0, 0, 0.565] as Vec3, rootTurn: [-90, 0, 0] as Vec3 };
/** On its back on the floor. */
export const ON_FLOOR = { rootAt: [0, 0, 0.11] as Vec3, rootTurn: [-90, 0, 0] as Vec3 };
/** Face down, head towards -Y. */
export const FACE_DOWN: Vec3 = [90, 0, 0];

export const ANKLE: Vec3 = [0.085, 0.03, 0.077];
export const KNEE_AHEAD: Vec3 = [0.15, -1.2, 0.55];
/** Feet planted where they stand, knees forward. */
export const FEET: Pose = { ankle: ANKLE, knee: KNEE_AHEAD };
/** Feet on the floor beside a flat bench, knees up. */
export const BENCH_LEGS: Pose = { ankle: [0.26, -0.44, 0.08], knee: [0.25, -0.55, 1.6] };
/** Sitting on a seat 0.45 high, feet flat in front. */
export const SEATED: Pose = {
  pelvisLoc: [0, -0.45, -0.08],
  ankle: [0.13, -0.42, 0.077],
  knee: [0.2, -1.4, 0.6],
};

/** A hinge at the hips, back flat, as a Romanian deadlift bottoms out. */
export const HINGE: Pose = { pelvisRot: [72, 0, 0], pelvisLoc: [0, -0.07, -0.17], neckRot: [-15, 0, 0], headRot: [-10, 0, 0] };
/** Bent over for rows and flyes: about 45 degrees. */
export const BENT_OVER: Pose = { pelvisLoc: [0, -0.12, -0.14], pelvisRot: [52, 0, 0], neckRot: [-15, 0, 0], headRot: [-10, 0, 0] };

export const STAND_VIEWS: ClipView[] = [
  { id: 'q', label: '3/4', dir: [1.3, -1.7, 0.45] },
  { id: 'side', label: 'Side', dir: [1, 0, 0.06] },
  { id: 'front', label: 'Front', dir: [0, -1, 0.12] },
];
/** Front first: for moves out to the sides. */
export const FRONT_VIEWS: ClipView[] = [STAND_VIEWS[2], STAND_VIEWS[0], STAND_VIEWS[1]];
/** Side first: for moves forward and back. */
export const SIDE_VIEWS: ClipView[] = [STAND_VIEWS[1], STAND_VIEWS[0], STAND_VIEWS[2]];
/** From behind, where the back's muscles show. */
const BACK_VIEW: ClipView = { id: 'back', label: 'Back', dir: [1.1, 1.7, 0.3] };
/** Hanging from a bar, whose post is in the way straight from the side: a little round from there. */
export const PULL_UP_VIEWS: ClipView[] = [{ ...BACK_VIEW, dir: [1.1, 1.7, 0.2] }, STAND_VIEWS[0], STAND_VIEWS[2]];
export const HANGING_VIEWS: ClipView[] = [STAND_VIEWS[0], { ...STAND_VIEWS[1], dir: [1, -0.5, 0.06] }, STAND_VIEWS[2]];
/** At a cable machine, which stands between the lifter and the front. */
export const CABLE_VIEWS: ClipView[] = [STAND_VIEWS[1], STAND_VIEWS[0], BACK_VIEW];
/** The same for the back's own: sat under it, its post is in the way from the front's corner too. */
export const CABLE_BACK_VIEWS: ClipView[] = [BACK_VIEW, STAND_VIEWS[1], STAND_VIEWS[0]];
export const PULLDOWN_VIEWS: ClipView[] = [{ ...BACK_VIEW, dir: [1.3, 1.7, 0.45] }, STAND_VIEWS[1]];
export const LYING_VIEWS: ClipView[] = [
  { id: 'q', label: '3/4', dir: [1.55, 1.6, 0.95] },
  { id: 'side', label: 'Side', dir: [2.4, -1.6, 0.3] },
  { id: 'top', label: 'Top', dir: [0.02, -0.22, 2.7] },
];
/** On the floor or face down: from the side first. */
export const FLOOR_VIEWS: ClipView[] = [
  { id: 'side', label: 'Side', dir: [1, 0, 0.25] },
  { id: 'q', label: '3/4', dir: [1.3, -1.5, 0.8] },
  { id: 'top', label: 'Top', dir: [0.3, -0.2, 2.5] },
];

export const FLAT_BENCH = { prop: 'bench' as const, at: [0, 0.33, 0] as Vec3 };

/** Reclined on the incline bench: back on its 40-degree pad, hips on the seat, feet on the floor in front. */
export const ON_INCLINE = { rootAt: [0, -0.109, 0.609] as Vec3, rootTurn: [-50, 0, 0] as Vec3 };
export const INCLINE_LEGS: Pose = { ankle: [0.2, -0.7, 0.08], knee: [0.25, -1.2, 1.2] };
export const INCLINE_BENCH = { prop: 'benchIncline' as const, at: [0, 0, 0] as Vec3 };
/** Sitting upright on the bench with a back, feet in front. */
export const ON_UPRIGHT = { rootAt: [0, -0.17, 0.907] as Vec3 };
export const UPRIGHT_SEAT: Pose = { pelvisLoc: [0, -0.33, 0], pelvisRot: [-8, 0, 0], ankle: [0.15, -0.62, 0.077], knee: [0.2, -1.4, 0.6] };
export const UPRIGHT_BENCH = { prop: 'benchUpright' as const, at: [0, 0, 0] as Vec3 };
/** Bent over at about 65 degrees, back flat: shoulders 0.33 forward, 0.99 up. */
export const BENT_65: Pose = { pelvisLoc: [0, -0.14, -0.15], pelvisRot: [65, 0, 0], neckRot: [-20, 0, 0], headRot: [-10, 0, 0] };
/** Views for a body lying back on a bench or the floor, from the side first. */
export const RECLINED_VIEWS: ClipView[] = [
  { id: 'side', label: 'Side', dir: [1, 0.05, 0.25] },
  { id: 'q', label: '3/4', dir: [1.3, -1.4, 0.7] },
  { id: 'front', label: 'Front', dir: [0.05, -1, 0.35] },
];
/** The same, from 3/4 first: where a barbell's plates would hide the body from the side. */
export const RECLINED_Q_VIEWS: ClipView[] = [RECLINED_VIEWS[1], RECLINED_VIEWS[0], RECLINED_VIEWS[2]];
