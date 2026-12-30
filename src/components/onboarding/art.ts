/**
 * The pictures of protein, body weight and the widgets, and where each sits on the 390 × 844 stage: x, y, width and
 * height. Written by `scripts/one/onboarding.py`; what they light is burgundy, for `tintOf` to turn.
 */
const at = (source: number, x: number, y: number, width: number, height: number) => ({ source, x, y, width, height });

export const dark = {
  'body-0': at(require('../../../assets/onboarding/dark/body-0.webp'), 128, 222, 132, 416),
  'body-1': at(require('../../../assets/onboarding/dark/body-1.webp'), 128, 222, 132, 416),
  'body-2': at(require('../../../assets/onboarding/dark/body-2.webp'), 128, 222, 132, 416),
  'plinth': at(require('../../../assets/onboarding/dark/plinth.webp'), 90, 606, 210, 88),
  'rod': at(require('../../../assets/onboarding/dark/rod.webp'), 0, 216, 390, 8),
  'week-front-0': at(require('../../../assets/onboarding/dark/week-front-0.webp'), 117.59, 199.08, 160.37, 525.87),
  'week-front-1': at(require('../../../assets/onboarding/dark/week-front-1.webp'), 117.59, 199.08, 160.37, 525.87),
  'week-back-0': at(require('../../../assets/onboarding/dark/week-back-0.webp'), 111.38, 192.86, 162.86, 523.39),
  'week-back-1': at(require('../../../assets/onboarding/dark/week-back-1.webp'), 111.38, 192.86, 162.86, 523.39),
};

export const light = {
  'body-0': at(require('../../../assets/onboarding/light/body-0.webp'), 130, 222, 130, 416),
  'body-1': at(require('../../../assets/onboarding/light/body-1.webp'), 130, 222, 130, 416),
  'body-2': at(require('../../../assets/onboarding/light/body-2.webp'), 130, 222, 130, 416),
  'plinth': at(require('../../../assets/onboarding/light/plinth.webp'), 90, 606, 210, 88),
  'rod': at(require('../../../assets/onboarding/light/rod.webp'), 0, 216, 390, 8),
  'week-front-0': at(require('../../../assets/onboarding/light/week-front-0.webp'), 117.59, 199.08, 160.37, 525.87),
  'week-front-1': at(require('../../../assets/onboarding/light/week-front-1.webp'), 117.59, 199.08, 160.37, 525.87),
  'week-back-0': at(require('../../../assets/onboarding/light/week-back-0.webp'), 111.38, 192.86, 162.86, 523.39),
  'week-back-1': at(require('../../../assets/onboarding/light/week-back-1.webp'), 111.38, 192.86, 162.86, 523.39),
};

export const mask = {
  'week-front-where-0': at(require('../../../assets/onboarding/mask/week-front-where-0.webp'), 117.59, 199.08, 160.37, 525.87),
  'week-front-where-1': at(require('../../../assets/onboarding/mask/week-front-where-1.webp'), 117.59, 199.08, 160.37, 525.87),
  'week-front-where-2': at(require('../../../assets/onboarding/mask/week-front-where-2.webp'), 117.59, 199.08, 160.37, 525.87),
  'week-front-where-3': at(require('../../../assets/onboarding/mask/week-front-where-3.webp'), 117.59, 199.08, 160.37, 525.87),
  'week-back-where-0': at(require('../../../assets/onboarding/mask/week-back-where-0.webp'), 111.38, 192.86, 162.86, 523.39),
  'week-back-where-1': at(require('../../../assets/onboarding/mask/week-back-where-1.webp'), 111.38, 192.86, 162.86, 523.39),
  'week-back-where-2': at(require('../../../assets/onboarding/mask/week-back-where-2.webp'), 111.38, 192.86, 162.86, 523.39),
  'week-back-where-3': at(require('../../../assets/onboarding/mask/week-back-where-3.webp'), 111.38, 192.86, 162.86, 523.39),
};
