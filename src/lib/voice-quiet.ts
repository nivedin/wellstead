/** How long the microphone stays quiet before speech counts as over: words in a phrase are closer than this. */
export const QUIET_FOR = 200;

/**
 * Tells from the microphone's loudness when someone starts and stops speaking, sooner than recognition decides
 * a phrase is over. The background, music or a gym, is a level that moves slowly; speech is `margin` above it.
 * `level` is in the platform's units (dB on iPhone, Android's -2 to 10), `at` in ms.
 */
export function quietDetector(
  margin: number,
  on: { speech: () => void; quiet: (at: number) => void; level?: (value: number) => void },
): (level: number, at: number) => void {
  let floor: number | null = null;
  let speaking = false;
  let loudAt = 0;
  return (level, at) => {
    // Falls to quiet quickly, rises to a louder room slowly, so speech doesn't become the background.
    floor = floor == null ? level : floor + (level - floor) * (level < floor ? 0.3 : 0.005);
    // How far over the room, 0 at the room and 1 well into speech.
    on.level?.(Math.min(Math.max((level - floor) / (margin * 2.5), 0), 1));
    if (level > floor + margin) {
      if (!speaking) on.speech();
      speaking = true;
      loudAt = at;
    } else if (speaking && at - loudAt >= QUIET_FOR) {
      speaking = false;
      on.quiet(loudAt);
    }
  };
}
