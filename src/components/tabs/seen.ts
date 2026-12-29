/** A canvas on Android blinks when its view stops or starts being quite opaque, so there it never is. */
const FULL = process.env.EXPO_OS === 'android' ? 0.999 : 1;

/** How much of a canvas shows: never quite none, which would hold iOS up when it's drawn to again. */
export const seen = (opacity: number) => {
  'worklet';
  return { opacity: Math.max(0.004, Math.min(FULL, opacity)) };
};

/** How much of what's over a canvas shows. iOS holds up a canvas that's wholly covered too, so there it never quite is. */
const COVERS = process.env.EXPO_OS === 'ios' ? 0.996 : FULL;
export const covers = (opacity: number) => {
  'worklet';
  return seen(Math.min(COVERS, opacity));
};
