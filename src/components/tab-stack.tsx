import { Stack } from 'expo-router';
import type { ReactNode } from 'react';

import { aboutClient } from '@/components/about-client';
import { useColors } from '@/constants/theme';

/** The stack inside each tab. Its pages have bars of their own. */
export function TabStack({ children }: { children?: ReactNode }) {
  const c = useColors();
  return (
    <Stack
      screenLayout={aboutClient}
      screenOptions={{
        animation: 'ios_from_right',
        headerShown: false,
        contentStyle: { backgroundColor: c.background },
      }}>
      {children}
    </Stack>
  );
}
