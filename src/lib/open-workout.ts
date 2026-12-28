import { router } from 'expo-router';
import { useEffect } from 'react';

/** How many pages of the running workout are open, whatever's over them. */
let open = 0;

/** Says that this page is the running workout's, when it `is`. */
export function useWorkoutPage(is: boolean): void {
  useEffect(() => {
    if (!is) return;
    open++;
    return () => {
      open--;
    };
  }, [is]);
}

/** Opens the running workout: from a page over it, by going back to it, as a push would open it a second time. */
export const openWorkout = (): void => (open > 0 ? router.dismissTo('/workout') : router.push('/workout'));

/** The same from a page that's gone once it has. */
export const openWorkoutInstead = (): void => (open > 0 ? router.dismissTo('/workout') : router.replace('/workout'));
