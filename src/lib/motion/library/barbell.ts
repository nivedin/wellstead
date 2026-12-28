import type { Clip } from '../pose';
import {
  BENCH_LEGS,
  BENT_OVER,
  FEET,
  FLAT_BENCH,
  FRONT_VIEWS,
  HINGE,
  INCLINE_BENCH,
  INCLINE_LEGS,
  LYING_VIEWS,
  ON_BENCH,
  ON_INCLINE,
  RECLINED_Q_VIEWS,
  RECLINED_VIEWS,
  SIDE_VIEWS,
  STAND_VIEWS,
  STANDING,
} from './common';

export const benchPress: Clip = {
  id: 'bench_press',
  held: 'barbell',
  ...ON_BENCH,
  fixed: [FLAT_BENCH],
  grip: { width: 0.3, thumb: -1 },
  tempo: [2.0, 1.0],
  concentric: 'second',
  views: LYING_VIEWS,
  poses: [
    { bar: [0, 0.48, 1.135], gripAngle: 90, elbow: [0.9, 0.3, 0.2], ...BENCH_LEGS },
    { bar: [0, 0.42, 0.93] },
    { bar: [0, 0.35, 0.72] },
  ],
};

export const squat: Clip = {
  id: 'squat',
  held: 'barbell',
  rootAt: STANDING,
  barOn: { bone: 'chest', at: [0, 0.3, -0.085] },
  grip: { width: 0.3, thumb: -1 },
  tempo: [2.0, 1.0],
  concentric: 'second',
  views: STAND_VIEWS,
  poses: [
    { gripAngle: 90, elbow: [0.45, 1.0, 0.9], ankle: [0.11, 0.03, 0.077], knee: [0.3, -1.2, 0.55] },
    // The hands turn with the back the bar lies on.
    { pelvisLoc: [0, -0.45, -0.2], pelvisRot: [38, 0, 0], neckRot: [-18, 0, 0], headRot: [-8, 0, 0], gripAngle: 112 },
  ],
};

export const deadlift: Clip = {
  id: 'deadlift',
  held: 'barbell',
  rootAt: STANDING,
  grip: { width: 0.24, thumb: -1 },
  tempo: [1.1, 1.5],
  holds: [0.4, 0.3],
  concentric: 'first',
  views: STAND_VIEWS,
  poses: [
    {
      pelvisLoc: [0, -0.28, -0.3],
      pelvisRot: [66, 0, 0],
      neckRot: [-12, 0, 0],
      headRot: [-10, 0, 0],
      bar: [0, -0.11, 0.225],
      gripAngle: -90,
      elbow: [0.35, 0.8, 0.6],
      ...FEET,
    },
    // Past the knees with the hips still back, so the bar goes up along the legs and not through them.
    { pelvisLoc: [0, -0.09, -0.17], pelvisRot: [56, 0, 0], bar: [0, -0.135, 0.5] },
    { pelvisLoc: [0, 0, 0], pelvisRot: [0, 0, 0], neckRot: [0, 0, 0], headRot: [0, 0, 0], bar: [0, -0.105, 0.83] },
  ],
};

export const romanianDeadlift: Clip = {
  id: 'romanian_deadlift',
  held: 'barbell',
  rootAt: STANDING,
  grip: { width: 0.24, thumb: -1 },
  tempo: [2.0, 1.0],
  concentric: 'second',
  views: STAND_VIEWS,
  poses: [
    { bar: [0, -0.105, 0.83], gripAngle: -90, elbow: [0.35, 0.8, 0.6], ...FEET },
    { ...HINGE, bar: [0, -0.115, 0.42] },
  ],
};

export const overheadPress: Clip = {
  id: 'overhead_press',
  held: 'barbell',
  rootAt: STANDING,
  grip: { width: 0.25, thumb: -1 },
  tempo: [1.0, 1.6],
  concentric: 'first',
  views: STAND_VIEWS,
  poses: [
    { bar: [0, -0.21, 1.49], gripAngle: 100, elbow: [0.5, -1.2, 0.6], neckRot: [-8, 0, 0], ...FEET },
    { bar: [0, -0.1, 1.78], gripAngle: 95, elbow: [0.9, -0.5, 1.2], neckRot: [-4, 0, 0] },
    { bar: [0, 0, 2.052], gripAngle: 88, elbow: [0.9, 0.2, 1.8], neckRot: [4, 0, 0] },
  ],
};

export const bentOverRow: Clip = {
  id: 'bent_over_row',
  held: 'barbell',
  rootAt: STANDING,
  grip: { width: 0.25, thumb: -1 },
  tempo: [1.0, 1.6],
  concentric: 'first',
  views: STAND_VIEWS,
  poses: [
    { ...BENT_OVER, bar: [0, -0.3, 0.5], gripAngle: -90, elbow: [0.5, 0.6, 0.6], ...FEET },
    { bar: [0, -0.17, 0.84], gripAngle: -104, elbow: [0.45, 1.0, 1.6] },
  ],
};

/** A curl: elbows still at the sides and wrists straight, the bar round them from the thighs to the shoulders. */
export const bicepCurlBarbell: Clip = {
  id: 'bicep_curl_bb',
  held: 'barbell',
  rootAt: STANDING,
  grip: { width: 0.2, thumb: 1 },
  tempo: [1.0, 1.8],
  concentric: 'first',
  views: STAND_VIEWS,
  poses: [
    { bar: [0, -0.084, 0.833], gripAngle: -102, elbow: [0.3, 0.9, 0.6], ...FEET },
    { bar: [0, -0.257, 0.946], gripAngle: -134 },
    { bar: [0, -0.356, 1.13], gripAngle: -166 },
    { bar: [0, -0.336, 1.327], gripAngle: -198 },
    { bar: [0, -0.238, 1.475], gripAngle: -228 },
  ],
};

export const ezBarCurl: Clip = { ...bicepCurlBarbell, id: 'ez_bar_curl', barProp: 'ezBar', grip: { width: 0.16, thumb: 1 } };

export const reverseCurl: Clip = {
  ...bicepCurlBarbell,
  id: 'reverse_curl',
  grip: { width: 0.2, thumb: -1 },
  poses: [
    { bar: [0, -0.041, 0.823], gripAngle: -102, elbow: [0.3, 0.9, 0.6], ...FEET },
    { bar: [0, -0.225, 0.913], gripAngle: -132 },
    { bar: [0, -0.346, 1.085], gripAngle: -164 },
    { bar: [0, -0.351, 1.283], gripAngle: -196 },
    { bar: [0, -0.27, 1.434], gripAngle: -224 },
  ],
};

export const shrugBarbell: Clip = {
  id: 'shrug_bb',
  held: 'barbell',
  rootAt: STANDING,
  grip: { width: 0.24, thumb: -1 },
  tempo: [0.8, 1.2],
  holds: [0.3, 0.4],
  concentric: 'first',
  views: FRONT_VIEWS,
  // The bar hangs a little lower than the hands reach, so it rides up with the shoulders.
  poses: [{ bar: [0, -0.1, 0.78], gripAngle: -90, elbow: [0.35, 0.8, 0.6], ...FEET }, { clavicleRot: [16, 0, 0] }],
};

export const uprightRow: Clip = {
  id: 'upright_row',
  held: 'barbell',
  rootAt: STANDING,
  grip: { width: 0.13, thumb: -1 },
  tempo: [1.0, 1.6],
  concentric: 'first',
  views: FRONT_VIEWS,
  poses: [
    { bar: [0, -0.1, 0.84], gripAngle: -90, elbow: [0.7, 0.2, 0.9], ...FEET },
    { bar: [0, -0.16, 1.32], elbow: [0.8, 0.1, 1.9] },
  ],
};

export const pushPress: Clip = {
  id: 'push_press',
  held: 'barbell',
  rootAt: STANDING,
  grip: { width: 0.25, thumb: -1 },
  tempo: [0.9, 1.5],
  holds: [0.2, 0.3],
  concentric: 'first',
  views: SIDE_VIEWS,
  poses: [
    { bar: [0, -0.21, 1.49], gripAngle: 100, elbow: [0.5, -1.2, 0.6], neckRot: [-8, 0, 0], ...FEET },
    { pelvisLoc: [0, -0.09, -0.02], bar: [0, -0.21, 1.4] },
    { pelvisLoc: [0, 0, 0], bar: [0, 0, 2.052], gripAngle: 88, elbow: [0.9, 0.2, 1.8], neckRot: [4, 0, 0] },
  ],
};

export const frontSquat: Clip = {
  id: 'front_squat',
  held: 'barbell',
  rootAt: STANDING,
  barOn: { bone: 'chest', at: [0, 0.24, 0.12] },
  grip: { width: 0.31, thumb: -1 },
  curl: [55, 70, 25],
  tempo: [2.0, 1.0],
  concentric: 'second',
  views: STAND_VIEWS,
  poses: [
    { gripAngle: 85, elbow: [0.7, -1.2, 1.4], ankle: [0.11, 0.03, 0.077], knee: [0.3, -1.2, 0.55] },
    { pelvisLoc: [0, -0.46, -0.22], pelvisRot: [22, 0, 0], neckRot: [-10, 0, 0], elbow: [0.7, -1.2, 0.95] },
  ],
};

export const goodMorning: Clip = {
  id: 'good_morning',
  held: 'barbell',
  rootAt: STANDING,
  barOn: { bone: 'chest', at: [0, 0.3, -0.085] },
  grip: { width: 0.3, thumb: -1 },
  tempo: [2.0, 1.2],
  concentric: 'second',
  views: STAND_VIEWS,
  poses: [
    { gripAngle: 90, elbow: [0.45, 1.0, 0.9], ...FEET },
    { pelvisLoc: [0, -0.05, -0.15], pelvisRot: [68, 0, 0], neckRot: [-20, 0, 0], headRot: [-10, 0, 0], gripAngle: 143, elbow: [0.45, 1.0, 1.6] },
  ],
};

export const stiffLegDeadlift: Clip = {
  id: 'stiff_leg_deadlift',
  held: 'barbell',
  rootAt: STANDING,
  grip: { width: 0.24, thumb: -1 },
  tempo: [2.0, 1.0],
  concentric: 'second',
  views: STAND_VIEWS,
  poses: [
    { bar: [0, -0.1, 0.86], gripAngle: -90, elbow: [0.35, 0.8, 0.6], ...FEET },
    { pelvisLoc: [0, -0.02, -0.18], pelvisRot: [82, 0, 0], neckRot: [-18, 0, 0], headRot: [-10, 0, 0], bar: [0, -0.04, 0.42] },
  ],
};

export const sumoDeadlift: Clip = {
  id: 'sumo_deadlift',
  held: 'barbell',
  rootAt: STANDING,
  grip: { width: 0.16, thumb: -1 },
  tempo: [1.1, 1.5],
  holds: [0.4, 0.3],
  concentric: 'first',
  views: STAND_VIEWS,
  poses: [
    {
      pelvisLoc: [0, -0.37, -0.14],
      pelvisRot: [56, 0, 0],
      neckRot: [-12, 0, 0],
      bar: [0, -0.1, 0.225],
      gripAngle: -90,
      elbow: [0.3, 0.8, 0.6],
      ankle: [0.33, 0.0, 0.077],
      knee: [1.2, -0.5, 0.55],
    },
    { pelvisLoc: [0, -0.05, 0], pelvisRot: [0, 0, 0], neckRot: [0, 0, 0], bar: [0, -0.115, 0.78] },
  ],
};

export const pendlayRow: Clip = {
  id: 'pendlay_row',
  held: 'barbell',
  rootAt: STANDING,
  grip: { width: 0.26, thumb: -1 },
  tempo: [0.8, 1.2],
  holds: [0.4, 0.1],
  concentric: 'first',
  views: STAND_VIEWS,
  poses: [
    { pelvisLoc: [0, -0.195, -0.17], pelvisRot: [76.5, 0, 0], neckRot: [-25, 0, 0], headRot: [-10, 0, 0], bar: [0, -0.36, 0.225], gripAngle: -90, elbow: [0.5, 0.6, 0.6], ...FEET },
    { bar: [0, -0.3, 0.685], gripAngle: -105, elbow: [0.5, 0.9, 1.5] },
  ],
};

export const closeGripBench: Clip = {
  ...benchPress,
  id: 'close_grip_bench',
  grip: { width: 0.17, thumb: -1 },
  poses: [
    { bar: [0, 0.457, 1.144], gripAngle: 92, elbow: [0.5, 0.45, 0.2], ...BENCH_LEGS },
    { bar: [0, 0.39, 0.92] },
    { bar: [0, 0.32, 0.76] },
  ],
};

export const skullCrusher: Clip = {
  id: 'skull_crusher_bb',
  held: 'barbell',
  barProp: 'ezBar',
  ...ON_BENCH,
  fixed: [FLAT_BENCH],
  grip: { width: 0.14, thumb: -1 },
  tempo: [1.8, 1.0],
  concentric: 'second',
  views: LYING_VIEWS,
  poses: [
    { bar: [0, 0.53, 1.146], gripAngle: 84, elbow: [0.35, 0.5, 1.8], ...BENCH_LEGS },
    { bar: [0, 0.8, 0.75], gripAngle: -20 },
  ],
};

export const inclineBenchPress: Clip = {
  id: 'incline_bench_press',
  held: 'barbell',
  ...ON_INCLINE,
  fixed: [INCLINE_BENCH],
  grip: { width: 0.3, thumb: -1 },
  tempo: [2.0, 1.0],
  concentric: 'second',
  views: RECLINED_Q_VIEWS,
  poses: [
    { bar: [0, 0.3, 1.53], gripAngle: 88, elbow: [0.9, 0.35, 0.7], ...INCLINE_LEGS },
    { bar: [0, 0.22, 1.06], gripAngle: 105 },
  ],
};

/** Shoulders on a bench, the bar across the hips, the hips driving up. */
export const hipThrust: Clip = {
  id: 'hip_thrust',
  held: 'barbell',
  barOn: { bone: 'pelvis', at: [0, 0.13, 0.17] },
  rootAt: [0, -0.25, 0.59],
  rootTurn: [-90, 0, 0],
  fixed: [{ prop: 'bench', at: [0, 0.38, 0], turn: [0, 0, 90] }],
  grip: { width: 0.27, thumb: -1 },
  tempo: [1.0, 1.6],
  holds: [0.2, 0.5],
  concentric: 'first',
  views: RECLINED_VIEWS,
  poses: [
    { bodyTurn: [24, 0, 0], bodyPivot: [0, 0.2, 0.5], gripAngle: -188, elbow: [0.9, 0.6, 0.3], ankle: [0.15, -0.72, 0.077], knee: [0.2, -0.75, 1.6] },
    { bodyTurn: [0, 0, 0], gripAngle: -203 },
  ],
};
