import { Directory, Paths } from 'expo-file-system';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';

import { atRest } from '@/lib/at-rest';
import { inFront, isInFront } from '@/lib/in-front';

let cleared = false;

/** Throws out the pictures of the sessions before, which no one else does. To be called before one's taken. */
export function clearStills() {
  if (cleared) return;
  cleared = true;
  try {
    const folder = new Directory(Paths.cache, 'GLView');
    if (folder.exists) folder.delete();
  } catch {
    // The next session tries again.
  }
}

type Draw<Args extends unknown[]> = (...args: Args) => WebGLFramebuffer;

/**
 * Pictures drawn offscreen, each as a file URI. Each is drawn once a session, so a list of them costs
 * no more than a list of images. `open` sets up what draws them, the first time one is asked for. `there` gives one
 * that's been drawn already, to be shown at once.
 */
export function stillsOf<Args extends unknown[]>(open: (gl: ExpoWebGLRenderingContext) => Promise<Draw<Args>>) {
  let opened: Promise<{ gl: ExpoWebGLRenderingContext; draw: Draw<Args> }> | null = null;
  /** One at a time: they share the context. */
  let queue: Promise<unknown> = Promise.resolve();
  const made = new Map<string, Promise<string>>();
  const drawn = new Map<string, string>();

  const ready = () => {
    if (!opened) {
      opened = GLView.createContextAsync().then(async (gl) => ({ gl, draw: await open(gl) }));
      // A failed start is tried again next time.
      opened.catch(() => (opened = null));
    }
    return opened;
  };

  const take = (...args: Args): Promise<string> => {
    const key = JSON.stringify(args);
    let still = made.get(key);
    if (!still) {
      still = queue.then(async () => {
        await inFront();
        await atRest();
        const { gl, draw } = await ready();
        clearStills();
        for (;;) {
          const snapshot = await GLView.takeSnapshotAsync(gl, { framebuffer: draw(...args), format: 'png' });
          // iOS stops drawing as the app leaves the front, under Control Centre too: what's taken then is the picture before.
          if (isInFront()) return snapshot.uri as string;
          await inFront();
        }
      });
      // A failure isn't kept, so the next ask tries again.
      still.then(
        (uri) => drawn.set(key, uri),
        () => made.delete(key),
      );
      queue = still.catch(() => {});
      made.set(key, still);
    }
    return still;
  };
  return Object.assign(take, { there: (...args: Args) => drawn.get(JSON.stringify(args)) });
}
