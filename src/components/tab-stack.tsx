import { Stack } from 'expo-router';
import type { ReactNode } from 'react';

import { screenListeners } from '@/components/glide/glide';
import { useColors } from '@/constants/theme';

/** The stack inside each tab. Its pages have bars of their own. */
export function TabStack({ children }: { children?: ReactNode }) {
  const c = useColors();
  return (
    <Stack
      screenListeners={screenListeners}
      screenOptions={{
        animation: 'ios_from_right',
        headerShown: false,
        contentStyle: { backgroundColor: c.background },
      }}>
      {children}
    </Stack>
  );
}
