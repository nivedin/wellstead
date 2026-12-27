import type { Clip } from '../pose';
import { FEET, FRONT_VIEWS, STANDING } from './common';

/** The hands go round the shoulders on straight arms, thumbs up, each handle's ring towards the other hand. */
export const bandPullApart: Clip = {
  id: 'band_pull_apart',
  held: 'dumbbells',
  dumbbellProp: 'handle',
  band: true,
  rootAt: STANDING,
  grip: { thumb: 1 },
  tempo: [1.0, 1.4],
  holds: [0.3, 0.3],
  concentric: 'first',
  views: FRONT_VIEWS,
  poses: [
    { db: [0.17, -0.54, 1.37], dbRot: [0, -90, 0], gripAngle: 180, elbow: [0.9, 0.3, 1.0], ...FEET },
    { db: [0.57, -0.38, 1.38], gripAngle: 222 },
    { db: [0.75, -0.14, 1.39], gripAngle: 255, chestRot: [-4, 0, 0] },
  ],
};
