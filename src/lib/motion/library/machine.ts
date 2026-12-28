import type { Clip } from '../pose';
import { LEG_CURL_PIVOT, LEG_EXTENSION_PIVOT } from '../props';
import { squat } from './barbell';
import { FLOOR_VIEWS, SIDE_VIEWS, STAND_VIEWS } from './common';

export const legExtension: Clip = {
  id: 'leg_extension',
  rootAt: [0, 0.1, 0.907],
  fixed: [{ prop: 'legExtension', at: [0, 0, 0] }],
  arc: LEG_EXTENSION_PIVOT,
  feetProp: { prop: 'roller', at: [0, -0.05, 0.06] },
  tempo: [1.0, 1.8],
  holds: [0.3, 0.4],
  concentric: 'first',
  views: SIDE_VIEWS,
  poses: [
    { pelvisLoc: [0, -0.25, 0], pelvisRot: [-12, 0, 0], ankle: [0.1, -0.4, 0.2], knee: [0.12, -1.0, 1.4], upperArmRot: [0, 0, -8] },
    { ankle: [0.1, -0.68, 0.46] },
  ],
};

export const lyingLegCurl: Clip = {
  id: 'lying_leg_curl',
  rootAt: [0, -0.05, 0.72],
  rootTurn: [90, 0, 0],
  fixed: [{ prop: 'legCurlBench', at: [0, 0, 0] }],
  arc: LEG_CURL_PIVOT,
  feetProp: { prop: 'roller', at: [0, 0.04, 0.05] },
  tempo: [1.0, 1.8],
  holds: [0.3, 0.4],
  concentric: 'first',
  views: FLOOR_VIEWS,
  poses: [
    { ankle: [0.085, 0.78, 0.75], heel: 75, knee: [0.1, 0.45, -0.5], plant: [0.26, -0.85, 0.62], elbow: [0.6, -0.6, 0.2], neckRot: [-25, 0, 0] },
    { ankle: [0.085, 0.47, 1.08], heel: 165 },
  ],
};

export const legPress: Clip = {
  id: 'leg_press',
  rootAt: [0, 0.42, 0.47],
  rootTurn: [-60, 0, 0],
  fixed: [{ prop: 'legPress', at: [0, 0, 0] }],
  feetProp: { prop: 'legPressPlate', at: [0, -0.06, 0.09] },
  tempo: [2.0, 1.0],
  concentric: 'second',
  // From behind the seat, not the front: from there the footplate hides the legs.
  views: [
    { id: 'side', label: 'Side', dir: [1, 0, 0.12] },
    { id: 'q', label: '3/4', dir: [1.25, 1.45, 0.95] },
    { id: 'top', label: 'Top', dir: [0.35, 0.5, 2.5] },
  ],
  poses: [
    // The soles flat on the footplate, which goes up the rails and back.
    { neckRot: [14, 0, 0], headRot: [6, 0, 0], heel: -120, ankle: [0.15, -0.023, 1.117], knee: [0.6, 1.2, 1.9] },
    { ankle: [0.15, 0.175, 0.919] },
  ],
};

/**
 * On a Smith machine the bar runs on rails, straight up and down: the feet a little forward, the hips
 * back and the chest more upright than a free squat, so the bar stays over one line all the way.
 */
export const smithSquat: Clip = {
  ...squat,
  id: 'smith_squat',
  barProp: 'smithBar',
  fixed: [{ prop: 'smithFrame', at: [0, 0.115, 0] }],
  views: STAND_VIEWS,
  poses: [
    { ...squat.poses[0], pelvisLoc: [0, -0.01, 0], ankle: [0.11, -0.1, 0.077] },
    { pelvisLoc: [0, -0.45, -0.16], pelvisRot: [14, 0, 0], neckRot: [-10, 0, 0], headRot: [-4, 0, 0], gripAngle: 100 },
  ],
};

