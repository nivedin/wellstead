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
    { db: [0.17, 0.45, 1.09], gripAngle: 90, elbow: [0.9, 0.3, 0.2], ...BENCH_LEGS },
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
    { ...HINGE, db: [0.15, -0.06, 0.42] },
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
    { db: [0.25, -0.05, 0.8], dbRot: [0, 0, 90], gripAngle: -90, elbow: [0.5, 0.5, 0.9], chestRot: [5, 0, 0], ...FEET },
    { db: [0.78, -0.08, 1.38], gripAngle: -180, elbow: [0.6, 0.4, 2.1] },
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
    { db: [0.25, -0.07, 0.82], gripAngle: -90, elbow: [0.3, 0.9, 0.6], ...FEET },
    { db: [0.25, -0.27, 1.08], gripAngle: -180 },
    { db: [0.24, -0.23, 1.27], gripAngle: -255 },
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
    { db: [0.25, -0.04, 0.83], dbRot: NEUTRAL, gripAngle: -90, elbow: [0.3, 0.9, 0.6], ...FEET },
    { db: [0.25, -0.3, 1.09], dbRot: [0, 90, 90] },
    { db: [0.24, -0.22, 1.3], dbRot: [0, 150, 90] },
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
    { db: [0.2, -0.08, 0.83], gripAngle: -90, elbow: [0.5, 0.6, 1.4], ...FEET },
    { db: [0.2, -0.6, 1.36], gripAngle: -180, elbow: [0.5, 0.2, 2.0] },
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
    { ...BENT_65, db: [0.2, -0.36, 0.4], dbRot: NEUTRAL, gripAngle: -90, elbow: [0.6, -0.3, 1.6], ...FEET },
    { db: [0.76, -0.36, 0.93], gripAngle: -180 },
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
    { db: [0.13, 0.42, 1.08], dbRot: NEUTRAL, gripAngle: 90, elbow: [0.9, 0.45, 0.2], ...BENCH_LEGS },
    { db: [0.62, 0.44, 0.7], gripAngle: 150 },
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
    { db: [0.16, 0.3, 1.45], gripAngle: 90, elbow: [0.9, 0.35, 0.7], ...INCLINE_LEGS },
    { db: [0.3, 0.22, 1.02] },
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
    { db: [0.23, 0.32, 0.3], gripAngle: -90, elbow: [0.3, 0.9, 0.4], ...INCLINE_LEGS },
    { db: [0.24, 0.0, 0.52], gripAngle: -180 },
    { db: [0.24, 0.06, 0.76], gripAngle: -250 },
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
    { ...UPRIGHT_SEAT, db: [0.3, -0.1, 1.12], gripAngle: 90, elbow: [0.9, -0.05, 0.8] },
    { db: [0.15, -0.07, 1.66], elbow: [0.9, 0.0, 1.4] },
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
    { db: [0.15, -0.07, 1.66], dbRot: [0, 0, 0], elbow: [0.9, 0.0, 1.4] },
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
      ankleR: [0.11, 0.42, 0.12],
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
