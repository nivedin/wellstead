import type { Clip } from '../pose';
import {
  BENCH_LEGS,
  BENT_65,
  FEET,
  FLAT_BENCH,
  FRONT_VIEWS,
  HINGE,
  INCLINE_BENCH,
  INCLINE_LEGS,
  LYING_VIEWS,
  ON_BENCH,
  ON_INCLINE,
  ON_UPRIGHT,
  RECLINED_Q_VIEWS,
  SIDE_VIEWS,
  STAND_VIEWS,
  STANDING,
  UPRIGHT_BENCH,
  UPRIGHT_SEAT,
} from './common';

export const benchPressDumbbell: Clip = {
  id: 'bench_press_db',
  held: 'dumbbells',
  ...ON_BENCH,
  fixed: [FLAT_BENCH],
  grip: { thumb: -1 },
  tempo: [2.0, 1.0],
  concentric: 'second',
  views: LYING_VIEWS,
  poses: [
    { db: [0.17, 0.456, 1.146], gripAngle: 90, elbow: [0.9, 0.3, 0.2], ...BENCH_LEGS },
    { db: [0.3, 0.38, 0.8] },
  ],
};

export const romanianDeadliftDumbbell: Clip = {
  id: 'romanian_deadlift_db',
  held: 'dumbbells',
  rootAt: STANDING,
  grip: { thumb: -1 },
  tempo: [2.0, 1.0],
  concentric: 'second',
  views: STAND_VIEWS,
  poses: [
    { db: [0.17, -0.11, 0.84], gripAngle: -90, elbow: [0.35, 0.8, 0.6], ...FEET },
    { ...HINGE, db: [0.15, -0.135, 0.42] },
  ],
};

export const lateralRaise: Clip = {
  id: 'lateral_raise',
  held: 'dumbbells',
  rootAt: STANDING,
  grip: { thumb: -1 },
  tempo: [1.0, 1.8],
  concentric: 'first',
  views: FRONT_VIEWS,
  poses: [
    { db: [0.254, -0.05, 0.831], dbRot: [0, 0, 90], gripAngle: -96, elbow: [0.5, 0.5, 0.9], chestRot: [5, 0, 0], ...FEET },
    { db: [0.514, -0.06, 0.921], gripAngle: -122, elbow: [0.6, 0.6, 1.2] },
    { db: [0.709, -0.07, 1.116], gripAngle: -148, elbow: [0.6, 0.6, 1.6] },
    { db: [0.799, -0.08, 1.376], gripAngle: -174, elbow: [0.6, 0.4, 2.1] },
  ],
};

export const bicepCurl: Clip = {
  id: 'bicep_curl',
  held: 'dumbbells',
  rootAt: STANDING,
  grip: { thumb: 1 },
  tempo: [1.0, 1.8],
  concentric: 'first',
  views: STAND_VIEWS,
  poses: [
    { db: [0.25, -0.073, 0.831], gripAngle: -100, elbow: [0.3, 0.9, 0.6], ...FEET },
    { db: [0.24, -0.257, 0.947], gripAngle: -134, elbow: [0.2, 0.9, 0.5] },
    { db: [0.24, -0.356, 1.13], gripAngle: -166 },
    { db: [0.24, -0.337, 1.329], gripAngle: -198 },
    { db: [0.24, -0.226, 1.489], gripAngle: -230 },
  ],
};

/** A neutral grip: the handle runs front to back, the thumb forward. Turning its Y pitches the handle up. */
const NEUTRAL = [0, 0, 90] as const;

export const hammerCurl: Clip = {
  id: 'hammer_curl',
  held: 'dumbbells',
  rootAt: STANDING,
  grip: { thumb: -1 },
  tempo: [1.0, 1.8],
  concentric: 'first',
  views: SIDE_VIEWS,
  poses: [
    { db: [0.25, -0.048, 0.83], dbRot: [0, 8, 90], gripAngle: -90, elbow: [0.3, 0.9, 0.6], ...FEET },
    { db: [0.25, -0.244, 0.939], dbRot: [0, 48, 90], elbow: [0.2, 0.9, 0.5] },
    { db: [0.25, -0.35, 1.117], dbRot: [0, 80, 90] },
    { db: [0.25, -0.341, 1.316], dbRot: [0, 112, 90] },
    { db: [0.24, -0.236, 1.49], dbRot: [0, 144, 90] },
  ],
};

export const frontRaise: Clip = {
  id: 'front_raise',
  held: 'dumbbells',
  rootAt: STANDING,
  grip: { thumb: -1 },
  tempo: [1.0, 1.8],
  concentric: 'first',
  views: SIDE_VIEWS,
  poses: [
    { db: [0.2, -0.095, 0.837], gripAngle: -100, elbow: [0.6, 0.4, 1.2], ...FEET },
    { db: [0.2, -0.312, 0.933], gripAngle: -124, elbow: [0.6, 0.4, 1.5] },
    { db: [0.2, -0.489, 1.116], gripAngle: -148, elbow: [0.6, 0.4, 1.8] },
    { db: [0.2, -0.576, 1.355], gripAngle: -172, elbow: [0.6, 0.4, 2.0] },
  ],
};

export const rearDeltFly: Clip = {
  id: 'rear_delt_fly',
  held: 'dumbbells',
  rootAt: STANDING,
  grip: { thumb: -1 },
  tempo: [1.0, 1.8],
  concentric: 'first',
  views: FRONT_VIEWS,
  poses: [
    { ...BENT_65, db: [0.2, -0.361, 0.384], dbRot: NEUTRAL, gripAngle: -92, elbow: [0.6, -0.3, 1.6], ...FEET },
    { db: [0.48, -0.37, 0.459], gripAngle: -120 },
    { db: [0.693, -0.37, 0.655], gripAngle: -148 },
    { db: [0.79, -0.362, 0.927], gripAngle: -174 },
  ],
};

export const shrugDumbbell: Clip = {
  id: 'shrug_db',
  held: 'dumbbells',
  rootAt: STANDING,
  grip: { thumb: -1 },
  tempo: [0.8, 1.2],
  holds: [0.3, 0.4],
  concentric: 'first',
  views: FRONT_VIEWS,
  poses: [{ db: [0.25, -0.03, 0.78], dbRot: NEUTRAL, gripAngle: -90, elbow: [0.4, 0.6, 0.9], ...FEET }, { clavicleRot: [16, 0, 0] }],
};

export const calfRaiseDumbbell: Clip = {
  id: 'calf_raise_db',
  held: 'dumbbells',
  rootAt: STANDING,
  grip: { thumb: -1 },
  tempo: [0.8, 1.4],
  holds: [0.3, 0.4],
  concentric: 'first',
  views: SIDE_VIEWS,
  poses: [
    { db: [0.25, -0.03, 0.79], dbRot: NEUTRAL, gripAngle: -90, elbow: [0.4, 0.6, 0.9], ...FEET },
    { rootAt: [0, 0, 0.977], ankle: [0.085, 0.04, 0.147], heel: 32 },
  ],
};

export const chestFly: Clip = {
  id: 'chest_fly_db',
  held: 'dumbbells',
  ...ON_BENCH,
  fixed: [FLAT_BENCH],
  grip: { thumb: 1 },
  tempo: [2.0, 1.0],
  concentric: 'second',
  views: LYING_VIEWS,
  poses: [
    { db: [0.13, 0.44, 1.102], dbRot: NEUTRAL, gripAngle: 84, elbow: [0.9, 0.45, 0.2], ...BENCH_LEGS },
    { db: [0.415, 0.44, 1.059], gripAngle: 113, elbow: [0.9, 0.45, 0.1] },
    { db: [0.643, 0.44, 0.884], gripAngle: 142, elbow: [0.8, 0.45, -0.2] },
    { db: [0.756, 0.44, 0.63], gripAngle: 170, elbow: [0.7, 0.45, -0.6] },
  ],
};

export const inclineBenchPressDumbbell: Clip = {
  id: 'incline_bench_press_db',
  held: 'dumbbells',
  ...ON_INCLINE,
  fixed: [INCLINE_BENCH],
  grip: { thumb: -1 },
  tempo: [2.0, 1.0],
  concentric: 'second',
  views: RECLINED_Q_VIEWS,
  poses: [
    { db: [0.16, 0.3, 1.538], gripAngle: 92, elbow: [0.9, 0.35, 0.7], ...INCLINE_LEGS },
    { db: [0.3, 0.22, 1.02], gripAngle: 113 },
  ],
};

export const inclineCurl: Clip = {
  id: 'incline_curl',
  held: 'dumbbells',
  ...ON_INCLINE,
  fixed: [INCLINE_BENCH],
  grip: { thumb: 1 },
  tempo: [1.0, 1.8],
  concentric: 'first',
  views: RECLINED_Q_VIEWS,
  poses: [
    { db: [0.23, 0.29, 0.32], gripAngle: -96, elbow: [0.3, 0.9, 0.4], ...INCLINE_LEGS },
    { db: [0.24, 0.065, 0.418], gripAngle: -131, elbow: [0.2, 0.9, 0.2] },
    { db: [0.24, -0.036, 0.614], gripAngle: -166 },
    { db: [0.24, -0.017, 0.811], gripAngle: -198 },
    { db: [0.24, 0.082, 0.96], gripAngle: -228 },
  ],
};

export const seatedOverheadPress: Clip = {
  id: 'seated_overhead_press_db',
  held: 'dumbbells',
  ...ON_UPRIGHT,
  fixed: [UPRIGHT_BENCH],
  grip: { thumb: -1 },
  tempo: [1.0, 1.8],
  concentric: 'first',
  views: STAND_VIEWS,
  poses: [
    { ...UPRIGHT_SEAT, db: [0.42, -0.1, 1.27], gripAngle: 90, elbow: [0.9, -0.05, 0.3] },
    { db: [0.2, -0.07, 1.716], elbow: [0.9, 0.0, 1.0] },
  ],
};

export const arnoldPress: Clip = {
  id: 'arnold_press',
  held: 'dumbbells',
  ...ON_UPRIGHT,
  fixed: [UPRIGHT_BENCH],
  grip: { thumb: -1 },
  tempo: [1.2, 1.8],
  concentric: 'first',
  views: STAND_VIEWS,
  poses: [
    { ...UPRIGHT_SEAT, db: [0.15, -0.25, 1.12], dbRot: [0, 0, 180], gripAngle: 90, elbow: [0.3, -0.9, 0.6] },
    { db: [0.28, -0.14, 1.32], dbRot: [0, 0, 90], elbow: [0.9, -0.3, 1.0] },
    { db: [0.15, -0.07, 1.716], dbRot: [0, 0, 0], gripAngle: 88, elbow: [0.9, 0.0, 1.4] },
  ],
};

export const tricepsKickback: Clip = {
  id: 'triceps_kickback',
  held: 'dumbbells',
  rootAt: STANDING,
  grip: { thumb: -1 },
  tempo: [1.0, 1.6],
  holds: [0.3, 0.3],
  concentric: 'first',
  views: SIDE_VIEWS,
  poses: [
    { ...BENT_65, db: [0.24, -0.07, 0.51], dbRot: NEUTRAL, gripAngle: -90, elbow: [0.3, 0.2, 1.6], ...FEET },
    { db: [0.24, 0.24, 0.73], dbRot: [0, -90, 90] },
  ],
};

export const lunge: Clip = {
  id: 'lunge_db',
  held: 'dumbbells',
  rootAt: STANDING,
  grip: { thumb: -1 },
  tempo: [1.6, 1.0],
  concentric: 'second',
  views: SIDE_VIEWS,
  poses: [
    {
      pelvisLoc: [0, -0.12, 0],
      // Below the hands' reach, so the dumbbells hang from straight arms.
      db: [0.25, 0.0, 0.3],
      dbRot: NEUTRAL,
      gripAngle: -90,
      elbow: [0.4, 0.6, 0.9],
      ankle: [0.11, -0.38, 0.077],
      knee: [0.15, -1.2, 0.5],
      ankleR: [0.11, 0.42, 0.177],
      kneeR: [0.12, -0.1, -1.0],
      heelR: 55,
    },
    { pelvisLoc: [0, -0.42, 0], pelvisRot: [5, 0, 0] },
  ],
};

export const bulgarianSplitSquat: Clip = {
  id: 'bulgarian_split_squat',
  held: 'dumbbells',
  rootAt: STANDING,
  fixed: [{ prop: 'bench', at: [0, 0.75, 0], turn: [0, 0, 90] }],
  grip: { thumb: -1 },
  tempo: [1.6, 1.0],
  concentric: 'second',
  views: SIDE_VIEWS,
  poses: [
    {
      pelvisLoc: [0, -0.14, 0],
      db: [0.25, 0.0, 0.3],
      dbRot: NEUTRAL,
      gripAngle: -90,
      elbow: [0.4, 0.6, 0.9],
      ankle: [0.11, -0.4, 0.077],
      knee: [0.15, -1.2, 0.5],
      ankleR: [0.11, 0.68, 0.52],
      kneeR: [0.12, 0.1, -1.0],
      heelR: 110,
    },
    { pelvisLoc: [0, -0.42, 0], pelvisRot: [15, 0, 0] },
  ],
};
