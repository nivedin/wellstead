import type { Clip, Pose, Vec3 } from '../pose';
import { CABLE_BACK_VIEWS, CABLE_VIEWS, FEET, FRONT_VIEWS, PULLDOWN_VIEWS, STANDING } from './common';

/** A tower in front, its arm's pulley overhead just in front of the body. */
const HIGH_IN_FRONT = { fixed: [{ prop: 'cableTower' as const, at: [0, -0.6, 0] as Vec3 }], cables: [[0, -0.3, 2.28]] as Vec3[] };
/** The same tower's pulley low, near the floor. */
const LOW_IN_FRONT = { fixed: [{ prop: 'cableTower' as const, at: [0, -0.6, 0] as Vec3 }], cables: [[0, -0.48, 0.14]] as Vec3[] };
/** A rope's end hanging down in the fist. */
const ROPE_DOWN: Vec3 = [0, 90, 0];

export const tricepsPushdown: Clip = {
  id: 'triceps_pushdown',
  held: 'barbell',
  barProp: 'cableBar',
  ...HIGH_IN_FRONT,
  rootAt: STANDING,
  grip: { width: 0.12, thumb: -1 },
  tempo: [1.0, 1.6],
  concentric: 'first',
  views: CABLE_VIEWS,
  poses: [
    { bar: [0, -0.3, 1.18], gripAngle: -180, elbow: [0.3, 1.0, 1.0], pelvisRot: [8, 0, 0], ...FEET },
    { bar: [0, -0.2, 0.84], gripAngle: -90 },
  ],
};

export const ropePushdown: Clip = {
  id: 'rope_pushdown',
  held: 'dumbbells',
  dumbbellProp: 'ropeEnd',
  rope: true,
  ...HIGH_IN_FRONT,
  rootAt: STANDING,
  grip: { thumb: -1 },
  tempo: [1.0, 1.6],
  concentric: 'first',
  views: CABLE_VIEWS,
  poses: [
    { db: [0.06, -0.3, 1.17], dbRot: ROPE_DOWN, gripAngle: 180, elbow: [0.3, 1.0, 1.0], pelvisRot: [8, 0, 0], ...FEET },
    { db: [0.16, -0.18, 0.82], dbRot: [0, 0, 0], gripAngle: 270 },
  ],
};

export const cableCurl: Clip = {
  id: 'cable_curl',
  held: 'barbell',
  barProp: 'cableBar',
  ...LOW_IN_FRONT,
  rootAt: STANDING,
  grip: { width: 0.15, thumb: 1 },
  tempo: [1.0, 1.8],
  concentric: 'first',
  views: CABLE_VIEWS.slice(0, 2),
  poses: [
    { bar: [0, -0.085, 0.833], gripAngle: -102, elbow: [0.3, 0.9, 0.6], ...FEET },
    { bar: [0, -0.257, 0.946], gripAngle: -134 },
    { bar: [0, -0.356, 1.13], gripAngle: -166 },
    { bar: [0, -0.336, 1.327], gripAngle: -198 },
    { bar: [0, -0.238, 1.475], gripAngle: -228 },
  ],
};

export const straightArmPulldown: Clip = {
  id: 'straight_arm_pulldown',
  held: 'barbell',
  barProp: 'cableBar',
  fixed: [{ prop: 'cableTower', at: [0, -1.0, 0] }],
  cables: [[0, -0.7, 2.28]],
  rootAt: STANDING,
  grip: { width: 0.2, thumb: -1 },
  tempo: [1.0, 1.6],
  concentric: 'first',
  views: CABLE_VIEWS,
  poses: [
    { pelvisLoc: [0, -0.04, -0.05], pelvisRot: [25, 0, 0], bar: [0, -0.62, 1.745], gripAngle: 140, elbow: [1.2, 0.2, 1.3], ...FEET },
    { bar: [0, -0.747, 1.529], gripAngle: 160 },
    { bar: [0, -0.769, 1.278], gripAngle: 182 },
    { bar: [0, -0.688, 1.038], gripAngle: 207 },
    { bar: [0, -0.52, 0.851], gripAngle: 229 },
    { bar: [0, -0.29, 0.75], gripAngle: 253 },
  ],
};

/** Sitting on a bench across, feet on the floor in front: shoulders about 1.1 up. */
const SEATED_ACROSS: Pose = { pelvisLoc: [0, -0.33, 0], ankle: [0.14, -0.4, 0.077], knee: [0.2, -1.4, 0.6] };

export const latPulldown: Clip = {
  id: 'lat_pulldown',
  held: 'barbell',
  barProp: 'latBar',
  fixed: [
    { prop: 'bench', at: [0, 0, 0], turn: [0, 0, 90] },
    { prop: 'cableTower', at: [0, -0.42, 0] },
  ],
  cables: [[0, -0.12, 2.28]],
  rootAt: STANDING,
  grip: { width: 0.42, thumb: -1 },
  tempo: [1.0, 1.8],
  concentric: 'first',
  views: PULLDOWN_VIEWS,
  poses: [
    { ...SEATED_ACROSS, bar: [0, -0.08, 1.66], gripAngle: 90, elbow: [0.9, 0.1, 0.8] },
    { bar: [0, -0.16, 1.3], gripAngle: 112, pelvisRot: [-8, 0, 0] },
  ],
};

export const seatedCableRow: Clip = {
  id: 'seated_cable_row',
  held: 'dumbbells',
  dumbbellProp: 'ropeEnd',
  rope: true,
  fixed: [
    { prop: 'bench', at: [0, 0.3, 0] },
    { prop: 'cableTower', at: [0, -1.25, 0] },
  ],
  cables: [[0, -1.1, 0.55]],
  rootAt: STANDING,
  grip: { thumb: -1 },
  tempo: [1.0, 1.8],
  concentric: 'first',
  views: CABLE_VIEWS,
  poses: [
    { pelvisLoc: [0, -0.33, 0], pelvisRot: [15, 0, 0], ankle: [0.14, -0.55, 0.077], knee: [0.2, -1.4, 0.8], db: [0.06, -0.688, 0.92], dbRot: ROPE_DOWN, gripAngle: 186, elbow: [0.3, 1.0, 0.9] },
    { pelvisRot: [-5, 0, 0], db: [0.1, -0.22, 0.88], gripAngle: 180 },
  ],
};

export const facePull: Clip = {
  id: 'face_pull',
  held: 'dumbbells',
  dumbbellProp: 'ropeEnd',
  rope: true,
  fixed: [{ prop: 'cableTower', at: [0, -1.05, 0] }],
  cables: [[0, -0.96, 1.72]],
  rootAt: STANDING,
  grip: { thumb: -1 },
  tempo: [1.0, 1.6],
  concentric: 'first',
  views: CABLE_BACK_VIEWS,
  poses: [
    { db: [0.08, -0.544, 1.604], dbRot: ROPE_DOWN, gripAngle: 191, elbow: [0.8, 0.2, 1.4], ...FEET },
    { db: [0.22, -0.06, 1.62], gripAngle: 208, elbow: [0.9, 0.3, 1.9] },
  ],
};

export const cableFly: Clip = {
  id: 'cable_fly',
  held: 'dumbbells',
  dumbbellProp: 'handle',
  fixed: [
    { prop: 'cableTower', at: [1.0, 0.05, 0], turn: [0, 0, 90] },
    { prop: 'cableTower', at: [-1.0, 0.05, 0], turn: [0, 0, -90] },
  ],
  cables: [[0.91, 0.05, 1.72]],
  rootAt: STANDING,
  grip: { thumb: -1 },
  tempo: [1.0, 1.8],
  concentric: 'first',
  views: FRONT_VIEWS.slice(0, 2),
  poses: [
    { pelvisRot: [12, 0, 0], db: [0.778, -0.13, 1.343], dbRot: ROPE_DOWN, gripAngle: 96, elbow: [0.6, 0.8, 1.2], ...FEET },
    { db: [0.651, -0.391, 1.223], gripAngle: 126 },
    { db: [0.398, -0.563, 1.162], gripAngle: 156 },
    { db: [0.09, -0.603, 1.174], gripAngle: 184 },
  ],
};
