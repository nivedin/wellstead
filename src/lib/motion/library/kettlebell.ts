import type { Clip, Pose } from '../pose';
import { SIDE_VIEWS, STANDING } from './common';

/** Feet wider than the hips, for the bell to pass between them. */
const WIDE: Pose = { ankle: [0.2, 0.03, 0.077], knee: [0.3, -1.2, 0.55] };

/** The bell goes round the shoulders on straight arms, `barRot` as far round as they are. */
export const kettlebellSwing: Clip = {
  id: 'kettlebell_swing',
  held: 'barbell',
  barProp: 'kettlebell',
  rootAt: STANDING,
  grip: { width: 0.03, thumb: -1 },
  tempo: [0.75, 0.95],
  holds: [0.12, 0.1],
  concentric: 'first',
  views: SIDE_VIEWS,
  poses: [
    {
      pelvisLoc: [0, -0.14, -0.2],
      pelvisRot: [62, 0, 0],
      neckRot: [-18, 0, 0],
      headRot: [-12, 0, 0],
      bar: [0, 0.056, 0.534],
      barRot: [34, 0, 0],
      gripAngle: -90,
      elbow: [0.5, 0.6, 1.0],
      ...WIDE,
    },
    {
      pelvisLoc: [0, -0.075, -0.125],
      pelvisRot: [38, 0, 0],
      neckRot: [-12, 0, 0],
      headRot: [-8, 0, 0],
      bar: [0, -0.228, 0.676],
      barRot: [-4, 0, 0],
    },
    {
      pelvisLoc: [0, -0.02, -0.03],
      pelvisRot: [10, 0, 0],
      neckRot: [-4, 0, 0],
      headRot: [-2, 0, 0],
      bar: [0, -0.448, 1.01],
      barRot: [-46, 0, 0],
    },
    {
      pelvisLoc: [0, -0.012, 0.012],
      pelvisRot: [-4, 0, 0],
      neckRot: [0, 0, 0],
      headRot: [0, 0, 0],
      bar: [0, -0.513, 1.362],
      barRot: [-84, 0, 0],
    },
  ],
};
