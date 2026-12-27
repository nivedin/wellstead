import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';

type Draw<Args extends unknown[]> = (...args: Args) => WebGLFramebuffer;

/**
 * Pictures drawn offscreen, each as a file URI. Each is drawn once a session, so a list of them costs
 * no more than a list of images. `open` sets up what draws them, the first time one is asked for.
 */
export function stillsOf<Args extends unknown[]>(open: (gl: ExpoWebGLRenderingContext) => Promise<Draw<Args>>) {
  let opened: Promise<{ gl: ExpoWebGLRenderingContext; draw: Draw<Args> }> | null = null;
  /** One at a time: they share the context. */
  let queue: Promise<unknown> = Promise.resolve();
  const made = new Map<string, Promise<string>>();

  const ready = () => {
    if (!opened) {
      opened = GLView.createContextAsync().then(async (gl) => ({ gl, draw: await open(gl) }));
      // A failed start is tried again next time.
      opened.catch(() => (opened = null));
    }
    return opened;
  };

  return (...args: Args): Promise<string> => {
    const key = JSON.stringify(args);
    let still = made.get(key);
    if (!still) {
      still = queue.then(async () => {
        const { gl, draw } = await ready();
        const snapshot = await GLView.takeSnapshotAsync(gl, { framebuffer: draw(...args), format: 'png' });
        return snapshot.uri as string;
      });
      // A failure isn't kept, so the next ask tries again.
      still.catch(() => made.delete(key));
      queue = still.catch(() => {});
      made.set(key, still);
    }
    return still;
  };
}
