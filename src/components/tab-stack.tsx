import { Stack } from 'expo-router';

import { useColors } from '@/constants/theme';

/** The stack inside each tab: large titles, header blending into the page. */
export function TabStack() {
  const c = useColors();
  const ios = process.env.EXPO_OS === 'ios';
  return (
    <Stack
      screenOptions={{
        headerLargeTitleEnabled: true,
        headerTransparent: ios,
        headerBlurEffect: ios ? 'systemChromeMaterial' : undefined,
        headerShadowVisible: false,
        headerStyle: ios ? undefined : { backgroundColor: c.background },
        headerTintColor: c.accent,
        // Android tints the title with headerTintColor; keep it neutral. iOS already does.
        headerTitleStyle: ios ? undefined : { color: c.text as string },
        contentStyle: { backgroundColor: c.background },
      }}
    />
  );
}
