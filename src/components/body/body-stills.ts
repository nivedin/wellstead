import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';

import { readModel } from './body-model';
import type { BodyLook, BodyStills, BodyTint } from './body-scene';

let stills: Promise<{ gl: ExpoWebGLRenderingContext; body: BodyStills }> | null = null;
/** One at a time: they share the context. */
let queue: Promise<unknown> = Promise.resolve();
const made = new Map<string, Promise<string>>();

function openStills() {
  stills ??= (async () => {
    const [{ createBodyStills }, gl, data] = await Promise.all([
      import('./body-scene'),
      GLView.createContextAsync(),
      readModel(),
    ]);
    return { gl, body: createBodyStills(gl, data) };
  })();
  return stills;
}

/**
 * A picture of the body, as a file URI. Each look is drawn once a session, offscreen, so a list of
 * them costs no more than a list of images.
 */
export function bodyStill(look: BodyLook, muscles: BodyTint[], yaw: number, width: number, height: number) {
  const key = JSON.stringify([look, muscles, yaw, width, height]);
  let still = made.get(key);
  if (!still) {
    still = queue.then(async () => {
      const { gl, body } = await openStills();
      const framebuffer = body.draw(look, muscles, yaw, width, height);
      const snapshot = await GLView.takeSnapshotAsync(gl, { framebuffer, format: 'png' });
      return snapshot.uri as string;
    });
    // A failure isn't kept, so the next ask tries again.
    still.catch(() => made.delete(key));
    queue = still.catch(() => {});
    made.set(key, still);
  }
  return still;
}
