import { router, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';

import { glide, type Carry } from '@/components/glide/glide';

import { setStarting } from './starting';

/** How many pages of the running workout are open, whatever's over them. */
let open = 0;

export const isWorkoutOpen = () => open > 0;

/** Says that this page is the running workout's, when it `is`; and once it's in its place and not `counting`, that it's begun. */
export function useWorkoutPage(is: boolean, counting: boolean): void {
  const navigation = useNavigation<{ addListener: (event: 'transitionEnd', then: () => void) => () => void }>();
  const [there, setThere] = useState(false);
  useEffect(() => {
    if (!is) return;
    open++;
    const stop = navigation.addListener('transitionEnd', () => setThere(true));
    return () => {
      open--;
      stop();
      setStarting(false);
    };
  }, [is, navigation]);
  const begun = is && there && !counting;
  useEffect(() => {
    if (begun) setStarting(false);
  }, [begun]);
}

/**
 * Opens the running workout, with what of the page it's opened from goes on to its own: from a page over it by going
 * back to it, as a push would open it a second time.
 */
export const openWorkout = (carry?: Carry): void =>
  open > 0 ? router.dismissTo('/workout') : glide({ carry, change: () => router.push('/workout') });

/** The same from a page that's gone once it has. */
export const openWorkoutInstead = (): void => (open > 0 ? router.dismissTo('/workout') : router.replace('/workout'));
