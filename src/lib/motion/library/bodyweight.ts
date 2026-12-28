import type { Clip, Pose } from '../pose';
import { FEET, FLOOR_VIEWS, HANGING_VIEWS, ON_FLOOR, PULL_UP_VIEWS, SIDE_VIEWS, STAND_VIEWS, STANDING } from './common';

/** Face down at 75 degrees from upright, toes on the floor 0.83 behind the root. */
const PUSH_UP_BODY = { rootAt: [0, 0, 0.35] as const, rootTurn: [75, 0, 0] as const };
const TOES: Pose['bodyPivot'] = [0, 0.83, 0];

export const pushUp: Clip = {
  id: 'push_up',
  ...PUSH_UP_BODY,
  tempo: [1.4, 1.0],
  concentric: 'second',
  views: FLOOR_VIEWS,
  poses: [
    { plant: [0.22, -0.52, 0], elbow: [0.6, 0.4, 0.7], bodyPivot: TOES, bodyTurn: [-1.8, 0, 0], neckRot: [-10, 0, 0] },
    { bodyTurn: [14, 0, 0] },
  ],
};

export const plank: Clip = {
  id: 'plank',
  rootAt: [0, 0, 0.245],
  rootTurn: [82, 0, 0],
  tempo: [1, 1],
  concentric: 'first',
  views: FLOOR_VIEWS,
  poses: [{ plant: [0.12, -0.8, 0], elbow: [0.25, -0.55, -1], neckRot: [-12, 0, 0] }],
};

export const crunch: Clip = {
  id: 'crunch',
  ...ON_FLOOR,
  tempo: [1.0, 1.4],
  holds: [0.3, 0.3],
  concentric: 'first',
  views: FLOOR_VIEWS,
  poses: [
    { ankle: [0.12, -0.48, 0.077], knee: [0.15, -0.3, 1.5], upperArmRot: [-124, -47, 39], forearmRot: [-126, 25, -5] },
    { spineRot: [22, 0, 0], chestRot: [18, 0, 0], neckRot: [12, 0, 0] },
  ],
};

export const gluteBridge: Clip = {
  id: 'glute_bridge',
  ...ON_FLOOR,
  tempo: [1.0, 1.6],
  holds: [0.3, 0.5],
  concentric: 'first',
  views: FLOOR_VIEWS,
  poses: [
    { ankle: [0.13, -0.45, 0.077], knee: [0.18, -0.2, 1.6], plant: [0.32, -0.05, 0], elbow: [1.2, 0.3, 0.1], bodyPivot: [0, 0.6, 0.1], bodyTurn: [0, 0, 0] },
    // Up onto the shoulders, the head left on the floor.
    { bodyTurn: [-26, 0, 0], neckRot: [20, 0, 0], headRot: [6, 0, 0] },
  ],
};

export const airSquat: Clip = {
  id: 'air_squat',
  rootAt: STANDING,
  tempo: [1.6, 1.0],
  concentric: 'second',
  views: SIDE_VIEWS,
  poses: [
    { ankle: [0.11, 0.03, 0.077], knee: [0.3, -1.2, 0.55], upperArmRot: [-10, 0, 0] },
    { pelvisLoc: [0, -0.45, -0.2], pelvisRot: [35, 0, 0], neckRot: [-15, 0, 0], upperArmRot: [-55, 0, 0] },
  ],
};

export const calfRaise: Clip = {
  id: 'calf_raise',
  rootAt: STANDING,
  tempo: [0.8, 1.4],
  holds: [0.3, 0.4],
  concentric: 'first',
  views: SIDE_VIEWS,
  poses: [{ ...FEET }, { rootAt: [0, 0, 0.977], ankle: [0.085, 0.04, 0.147], heel: 32 }],
};

/** Hanging from a bar 2.3 up, arms straight, knees soft. */
const HANG: Pose = { rootAt: [0, 0, 1.17], bar: [0, 0, 2.3], gripAngle: 90, thighRot: [8, 0, 0], shinRot: [-25, 0, 0] };

export const pullUp: Clip = {
  id: 'pull_up',
  held: 'barbell',
  barProp: 'pullupBar',
  fixedHold: true,
  grip: { width: 0.33, thumb: -1 },
  tempo: [1.0, 1.8],
  holds: [0.3, 0.3],
  concentric: 'first',
  views: PULL_UP_VIEWS,
  poses: [
    { ...HANG, elbow: [0.8, 0.15, 1.2] },
    { rootAt: [0, 0.17, 1.65], neckRot: [-8, 0, 0] },
  ],
};

export const chinUp: Clip = {
  ...pullUp,
  id: 'chin_up',
  grip: { width: 0.2, thumb: 1 },
  poses: [
    { ...HANG, elbow: [0.4, -0.6, 1.2] },
    { rootAt: [0, 0.17, 1.65], neckRot: [-8, 0, 0] },
  ],
};

export const hangingLegRaise: Clip = {
  id: 'hanging_leg_raise',
  held: 'barbell',
  barProp: 'pullupBar',
  fixedHold: true,
  grip: { width: 0.33, thumb: -1 },
  tempo: [1.2, 1.6],
  concentric: 'first',
  views: HANGING_VIEWS,
  poses: [
    { ...HANG, elbow: [0.8, 0.15, 1.2], thighRot: [0, 0, 0], shinRot: [0, 0, 0] },
    { thighRot: [88, 0, 0], shinRot: [-5, 0, 0] },
  ],
};

/** Arms straight on parallel bars 1.25 up, 0.25 out, knees bent and feet behind. */
const DIP_TOP: Pose = {
  rootAt: [0, -0.035, 1.33],
  db: [0.25, 0, 1.25],
  dbRot: [0, 0, 90],
  gripAngle: -90,
  thighRot: [8, 0, 0],
  shinRot: [-80, 0, 0],
};

export const tricepsDip: Clip = {
  id: 'triceps_dip',
  held: 'dumbbells',
  dumbbellProp: 'dipBar',
  fixedHold: true,
  grip: { thumb: -1 },
  tempo: [1.6, 1.0],
  concentric: 'second',
  views: STAND_VIEWS,
  poses: [
    { ...DIP_TOP, elbow: [0.3, 1.0, 1.4] },
    { rootAt: [0, -0.035, 1.05], pelvisRot: [5, 0, 0] },
  ],
};

export const chestDip: Clip = {
  ...tricepsDip,
  id: 'chest_dip',
  views: STAND_VIEWS,
  poses: [
    { ...DIP_TOP, pelvisRot: [15, 0, 0], elbow: [0.7, 0.8, 1.3] },
    { rootAt: [0, -0.02, 1.05], pelvisRot: [28, 0, 0] },
  ],
};
