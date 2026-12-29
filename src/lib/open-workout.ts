import { router, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';

import { glide, type Carry } from '@/components/glide/glide';
import type { Db } from '@/db/types';

import { ofClient } from './of-client';
import { setStarting } from './starting';

/** How many pages of the running workout are open, whatever's over them. */
let open = 0;

export const isWorkoutOpen = () => open > 0;

/**
 * Says that this page is the running workout's, when it `is`; and once it's in its place and not `counting`, that it's
 * begun. There's one in all: a client's takes the place of another's.
 */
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

const page = (db: Db) => ({ pathname: '/workout', params: ofClient(db) }) as const;

/**
 * Opens the running workout, as one movement with what of the page it's opened from goes on to its own, or with nothing
 * that does the system's way: from a page over it by going back to it, as a push would open it a second time.
 */
export function openWorkout(db: Db, carry?: Carry): void {
  const change = () => router.push(page(db));
  if (open > 0) router.dismissTo(page(db));
  else if (carry) glide({ carry, change });
  else change();
}

/** The same from a page that's gone once it has. */
export const openWorkoutInstead = (db: Db): void => (open > 0 ? router.dismissTo(page(db)) : router.replace(page(db)));
