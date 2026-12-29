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

/** A picture that's to be drawn, and who waits for it. */
type Wish<Args> = { args: Args; told: Set<{ made: (uri: string) => void; failed: (error: unknown) => void }>; later: boolean };

/**
 * Pictures drawn offscreen, each as a file URI. Each is drawn once a session, so a list of them costs
 * no more than a list of images. `open` sets up what draws them, the first time one is asked for. Those to be seen come
 * before those that are for `later`. `want` tells once it's drawn, and gives back what takes that back: one that no one
 * waits for any more isn't drawn. `there` gives one that's been drawn already, to be shown at once.
 */
export function stillsOf<Args extends unknown[]>(open: (gl: ExpoWebGLRenderingContext) => Promise<Draw<Args>>) {
  let opened: Promise<{ gl: ExpoWebGLRenderingContext; draw: Draw<Args> }> | null = null;
  const drawn = new Map<string, string>();
  /** In the order they were asked for. */
  const wishes = new Map<string, Wish<Args>>();
  let drawing = false;

  const ready = () => {
    if (!opened) {
      opened = GLView.createContextAsync().then(async (gl) => ({ gl, draw: await open(gl) }));
      // A failed start is tried again next time.
      opened.catch(() => (opened = null));
    }
    return opened;
  };

  async function draw(args: Args): Promise<string> {
    const { gl, draw } = await ready();
    clearStills();
    for (;;) {
      const snapshot = await GLView.takeSnapshotAsync(gl, { framebuffer: draw(...args), format: 'png' });
      // iOS stops drawing as the app leaves the front, under Control Centre too: what's taken then is the picture before.
      if (isInFront()) return snapshot.uri as string;
      await inFront();
    }
  }

  /** One at a time: they share the context. */
  async function grant() {
    if (drawing) return;
    drawing = true;
    while (wishes.size > 0) {
      await inFront();
      await atRest();
      const all = [...wishes];
      const next = all.find(([, { later }]) => !later) ?? all[0];
      if (!next) break;
      const [key, mine] = next;
      try {
        const uri = await draw(mine.args);
        drawn.set(key, uri);
        mine.told.forEach(({ made }) => made(uri));
      } catch (error) {
        // A failure isn't kept, so the next ask tries again.
        mine.told.forEach(({ failed }) => failed(error));
      }
      // Taken back meanwhile and asked for again, it's another wish.
      if (wishes.get(key) === mine) wishes.delete(key);
    }
    drawing = false;
  }

  function wish(args: Args, later: boolean, made: (uri: string) => void, failed: (error: unknown) => void): () => void {
    const key = JSON.stringify(args);
    const had = drawn.get(key);
    if (had !== undefined) {
      made(had);
      return () => {};
    }
    const mine = wishes.get(key) ?? { args, told: new Set(), later };
    if (!later) mine.later = false;
    const one = { made, failed };
    mine.told.add(one);
    wishes.set(key, mine);
    grant();
    return () => {
      mine.told.delete(one);
      if (mine.told.size === 0 && wishes.get(key) === mine) wishes.delete(key);
    };
  }

  const ask = (later: boolean) => (...args: Args) => new Promise<string>((made, failed) => void wish(args, later, made, failed));
  return Object.assign(ask(false), {
    later: ask(true),
    want: (made: (uri: string) => void, ...args: Args) => wish(args, false, made, () => {}),
    there: (...args: Args) => drawn.get(JSON.stringify(args)),
  });
}
