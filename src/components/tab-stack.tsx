import { Stack } from 'expo-router';
import type { ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { hex, useColors } from '@/constants/theme';

/** The stack inside each tab: large titles, header blending into the page. */
export function TabStack({ children }: { children?: ReactNode }) {
  const c = useColors();
  const text = hex[useColorScheme() === 'dark' ? 'dark' : 'light'].text;
  const ios = process.env.EXPO_OS === 'ios';
  return (
    <Stack
      screenOptions={{
        animation: 'ios_from_right',
        headerLargeTitleEnabled: true,
        headerTransparent: ios,
        headerShadowVisible: false,
        headerStyle: ios ? undefined : { backgroundColor: c.background },
        headerTintColor: c.accent,
        // headerTintColor is for the buttons; it would tint the titles too.
        headerTitleStyle: { color: text },
        headerLargeTitleStyle: { color: text },
        contentStyle: { backgroundColor: c.background },
      }}>
      {children}
    </Stack>
  );
}
