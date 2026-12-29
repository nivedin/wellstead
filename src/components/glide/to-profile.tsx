import { useWindowDimensions } from 'react-native';

import { useWorkoutBarPadding } from '@/components/workout-bar';
import { useSettings } from '@/db/use-query';
import { fitSelf } from '@/lib/tabs/fit';
import { PROFILE } from '@/lib/tabs/turntable';
import { useWindowInsets } from '@/lib/window-insets';

import { glideTo } from './glide';
import { useTitle } from './to-workout';

/** Opens Profile: the name in the greeting goes to its top, and the body steps back till all of it is there. */
export function useToProfile(): () => void {
  const { top, bottom } = useWindowInsets();
  const { width, height } = useWindowDimensions();
  const bar = useWorkoutBarPadding();
  const name = useSettings()?.name;
  const title = useTitle();
  return () => {
    const { left, top: down, ...size } = fitSelf(width, height - bottom - bar, top, height).stands;
    glideTo('/profile', {
      ...(name && { who: title(name, top) }),
      body: { spot: { x: left, y: down, ...size }, look: { of: 'stand', view: PROFILE } },
    });
  };
}
