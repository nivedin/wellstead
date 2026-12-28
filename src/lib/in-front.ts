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
