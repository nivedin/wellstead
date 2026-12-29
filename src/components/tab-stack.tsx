import { Stack } from 'expo-router';
import type { ReactNode } from 'react';

import { aboutClient } from '@/components/about-client';
import { screenListeners, useGliding } from '@/components/glide/glide';
import { useColors } from '@/constants/theme';

/** The stack inside each tab. Its pages have bars of their own. */
export function TabStack({ children }: { children?: ReactNode }) {
  const c = useColors();
  // A page in here that's left with one over the tabs goes at once, under what glides.
  const gliding = useGliding();
  return (
    <Stack
      screenLayout={aboutClient}
      screenListeners={screenListeners}
      screenOptions={{
        animation: gliding ? 'none' : 'ios_from_right',
        headerShown: false,
        contentStyle: { backgroundColor: c.background },
      }}>
      {children}
    </Stack>
  );
}
