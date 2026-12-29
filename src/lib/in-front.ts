import { AppState } from 'react-native';

/** iOS draws nothing for an app that isn't in front, and a wait for it to would hold everything up. */
export const isInFront = () => AppState.currentState === 'active';

/** Once the app is in front. */
export const inFront = () =>
  new Promise<void>((resolve) => {
    if (isInFront()) return resolve();
    const listening = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      listening.remove();
      resolve();
    });
  });

/** Whether the app is put away from here on, until it's `done` being asked. */
export function putAway() {
  let was = false;
  const listening = AppState.addEventListener('change', (state) => {
    if (state === 'background') was = true;
  });
  return { was: () => was, done: () => listening.remove() };
}

/** Android is done with bringing the app back so long after it says so, in ms. */
const SETTLES = 500;

/**
 * Calls `redraw` as they come back to the app, and once more when that has settled. Someone who leaves and comes back at
 * once can find what was last drawn gone on Android, and nothing draws a picture again that stays as it is.
 */
export function onReturn(redraw: () => void): () => void {
  let settled: ReturnType<typeof setTimeout> | undefined;
  const listening = AppState.addEventListener('change', (state) => {
    clearTimeout(settled);
    if (state !== 'active') return;
    redraw();
    settled = setTimeout(redraw, SETTLES);
  });
  return () => {
    clearTimeout(settled);
    listening.remove();
  };
}

/** How long an answer may take once they're back in the app, in ms. */
const LATE = 4000;

/**
 * What something of the phone's own over the app answers, or `nothing` if it never does: coming back by the app's icon
 * closes it, and Android doesn't always say so. On iOS it's still there when they come back.
 */
export function orBack<T, N>(asked: Promise<T>, nothing: N): Promise<T | N> {
  if (process.env.EXPO_OS !== 'android') return asked;
  return new Promise((resolve, reject) => {
    let late: ReturnType<typeof setTimeout> | undefined;
    const done = () => {
      clearTimeout(late);
      listening.remove();
    };
    const listening = AppState.addEventListener('change', (state) => {
      clearTimeout(late);
      if (state !== 'active') return;
      late = setTimeout(() => {
        done();
        resolve(nothing);
      }, LATE);
    });
    asked.finally(done).then(resolve, reject);
  });
}
