import type { ExpoWebGLRenderingContext } from 'expo-gl';

/** Whether a graphics chip draws it. A simulator without one takes seconds for each picture. */
export const hasChip = (gl: ExpoWebGLRenderingContext) =>
  !/software|swiftshader|llvmpipe/i.test(String(gl.getParameter(gl.RENDERER)));

/** Whether there's still something to draw on. Once that's gone, nothing asked of it is answered. */
export const isThere = (gl: ExpoWebGLRenderingContext) => gl.getError() !== undefined;

/**
 * Runs what draws, or gets ready to, and gives back what that does. Android takes away what a page is drawn on as the page
 * goes, even in the middle of this, and three.js trips over what it's no longer given: then there's no one to see it, and
 * it's nothing. Any other error is still one.
 */
export function whileThere<T>(gl: ExpoWebGLRenderingContext, draw: () => T): T | undefined {
  try {
    return draw();
  } catch (error) {
    if (isThere(gl)) throw error;
    return undefined;
  }
}

/** Draws in the next frame, if there's still something to draw on. An error in a frame would end the app. */
export const nextFrame = (gl: ExpoWebGLRenderingContext, draw: (now: number) => void) =>
  requestAnimationFrame((now) => whileThere(gl, () => draw(now)));

/**
 * Has what a scene let go of freed at once. That's only asked for with the next frame, and once a scene has ended or its page
 * is away there isn't one. On Android what's still kept then may never be freed; iOS does it with the view.
 */
export function freeNow(gl: ExpoWebGLRenderingContext) {
  if (process.env.EXPO_OS === 'android') isThere(gl);
}
