import { STAGE } from '../one/camera';
import type { Fit } from '../one/scenes';

/** Where the picture's things are on its stage: the logo's top, and the lifter's feet. */
const LOGO = 80;
const FEET = 525;
/** From the feet to the name. */
const UNDER = 35;
/** The least there is over the logo, under the status bar. */
const OVER = 21;
/** The picture grows this far on a wide screen: past that it would be soft. */
const MOST = 1.7;

/** What's under the picture, in points at the usual text size: the name, what it is, the button and Sign In. */
export const words = { name: 52, line: 26, gap: 4, button: 64, over: 24, between: 5, account: 48 };

export type WelcomeFit = {
  fit: Fit;
  /** Where the name starts, and the room under the last line. */
  name: number;
  foot: number;
};

/** Fits the first screen: the words stand at its foot, `text` times their size, and the picture over them as large as there's room for. */
export function fitWelcome(width: number, height: number, insets: { top: number; bottom: number }, text: number): WelcomeFit {
  const foot = Math.max(insets.bottom, 12) + 1;
  const said = (words.name + 2 * words.line) * text + words.gap;
  const name = height - foot - words.account - words.between - words.button - words.over - said;
  const tall = (name - UNDER - insets.top - OVER) / (FEET - LOGO);
  const k = Math.min(MOST, width / STAGE.width, tall);
  return { fit: { k, x: (width - STAGE.width * k) / 2, y: name - UNDER - FEET * k }, name, foot };
}
