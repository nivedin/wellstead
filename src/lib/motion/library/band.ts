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
    { db: [0.169, -0.565, 1.367], dbRot: [0, -90, 0], gripAngle: 180, elbow: [0.9, 0.3, 1.0], ...FEET },
    { db: [0.421, -0.518, 1.361], gripAngle: 205 },
    { db: [0.632, -0.368, 1.369], gripAngle: 230 },
    { db: [0.76, -0.144, 1.389], gripAngle: 253, chestRot: [-4, 0, 0] },
  ],
};
