import type { Clip } from '../pose';
import { squat } from './barbell';
import { FLOOR_VIEWS, SIDE_VIEWS, STAND_VIEWS } from './common';

export const legExtension: Clip = {
  id: 'leg_extension',
  rootAt: [0, 0.1, 0.907],
  fixed: [{ prop: 'legExtension', at: [0, 0, 0] }],
  feetProp: { prop: 'roller', at: [0, -0.05, 0.06] },
  tempo: [1.0, 1.8],
  holds: [0.3, 0.4],
  concentric: 'first',
  views: SIDE_VIEWS,
  poses: [
    { pelvisLoc: [0, -0.25, 0], pelvisRot: [-12, 0, 0], ankle: [0.1, -0.4, 0.2], knee: [0.12, -1.0, 1.4], upperArmRot: [0, 0, -8] },
    { ankle: [0.1, -0.68, 0.6] },
  ],
};

export const lyingLegCurl: Clip = {
  id: 'lying_leg_curl',
  rootAt: [0, -0.05, 0.72],
  rootTurn: [90, 0, 0],
  fixed: [{ prop: 'legCurlBench', at: [0, 0, 0] }],
  feetProp: { prop: 'roller', at: [0, 0.04, 0.05] },
  tempo: [1.0, 1.8],
  holds: [0.3, 0.4],
  concentric: 'first',
  views: FLOOR_VIEWS,
  poses: [
    { ankle: [0.085, 0.78, 0.75], knee: [0.1, 0.45, -0.5], plant: [0.26, -0.85, 0.62], elbow: [0.6, -0.6, 0.2], neckRot: [-25, 0, 0] },
    { ankle: [0.085, 0.47, 1.08] },
  ],
};

export const legPress: Clip = {
  id: 'leg_press',
  rootAt: [0, 0.42, 0.62],
  rootTurn: [-48, 0, 0],
  fixed: [{ prop: 'legPress', at: [0, 0.18, 0.15] }],
  feetProp: { prop: 'legPressPlate', at: [0, -0.06, 0.06] },
  tempo: [2.0, 1.0],
  concentric: 'second',
  views: SIDE_VIEWS,
  poses: [
    { ankle: [0.14, -0.38, 0.72], knee: [0.2, 0.2, 2.0] },
    { ankle: [0.14, -0.08, 0.49] },
  ],
};

export const smithSquat: Clip = {
  ...squat,
  id: 'smith_squat',
  fixed: [{ prop: 'smithFrame', at: [0, 0.1, 0] }],
  views: STAND_VIEWS,
};

