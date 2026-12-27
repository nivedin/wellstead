/**
 * The pictures of the day's own pages, and where each sits on the 390 × 844 stage: x, y, width and height. Written
 * by `scripts/one/stage.py`; what they light is burgundy, for `accentMatrix` to turn.
 */
const at = (source: number, x: number, y: number, width: number, height: number) => ({ source, x, y, width, height });

export const dark = {
  'bottle-empty': at(require('../../../assets/stage/dark/bottle-empty.webp'), 90, 220, 210, 474),
  'bottle-half': at(require('../../../assets/stage/dark/bottle-half.webp'), 90, 220, 210, 474),
  'bottle-full': at(require('../../../assets/stage/dark/bottle-full.webp'), 90, 220, 210, 474),
  'stairs-0': at(require('../../../assets/stage/dark/stairs-0.webp'), 2, 210, 336, 372),
  'stairs-1': at(require('../../../assets/stage/dark/stairs-1.webp'), 2, 210, 336, 372),
  'stairs-2': at(require('../../../assets/stage/dark/stairs-2.webp'), 2, 210, 336, 372),
  'stairs-3': at(require('../../../assets/stage/dark/stairs-3.webp'), 2, 210, 336, 372),
  'stairs-4': at(require('../../../assets/stage/dark/stairs-4.webp'), 2, 210, 336, 372),
  'stairs-5': at(require('../../../assets/stage/dark/stairs-5.webp'), 2, 210, 336, 372),
  'stairs-6': at(require('../../../assets/stage/dark/stairs-6.webp'), 2, 210, 336, 372),
  'stairs-7': at(require('../../../assets/stage/dark/stairs-7.webp'), 2, 210, 336, 372),
  'stairs-8': at(require('../../../assets/stage/dark/stairs-8.webp'), 2, 210, 336, 372),
  'stairs-9': at(require('../../../assets/stage/dark/stairs-9.webp'), 2, 210, 336, 372),
  'stairs-10': at(require('../../../assets/stage/dark/stairs-10.webp'), 2, 210, 336, 372),
};

export const light = {
  'bottle-empty': at(require('../../../assets/stage/light/bottle-empty.webp'), 90, 220, 210, 474),
  'bottle-half': at(require('../../../assets/stage/light/bottle-half.webp'), 90, 220, 210, 474),
  'bottle-full': at(require('../../../assets/stage/light/bottle-full.webp'), 90, 220, 210, 474),
  'stairs-0': at(require('../../../assets/stage/light/stairs-0.webp'), 2, 210, 336, 372),
  'stairs-1': at(require('../../../assets/stage/light/stairs-1.webp'), 2, 210, 336, 372),
  'stairs-2': at(require('../../../assets/stage/light/stairs-2.webp'), 2, 210, 336, 372),
  'stairs-3': at(require('../../../assets/stage/light/stairs-3.webp'), 2, 210, 336, 372),
  'stairs-4': at(require('../../../assets/stage/light/stairs-4.webp'), 2, 210, 336, 372),
  'stairs-5': at(require('../../../assets/stage/light/stairs-5.webp'), 2, 210, 336, 372),
  'stairs-6': at(require('../../../assets/stage/light/stairs-6.webp'), 2, 210, 336, 372),
  'stairs-7': at(require('../../../assets/stage/light/stairs-7.webp'), 2, 210, 336, 372),
  'stairs-8': at(require('../../../assets/stage/light/stairs-8.webp'), 2, 210, 336, 372),
  'stairs-9': at(require('../../../assets/stage/light/stairs-9.webp'), 2, 210, 336, 372),
  'stairs-10': at(require('../../../assets/stage/light/stairs-10.webp'), 2, 210, 336, 372),
};
