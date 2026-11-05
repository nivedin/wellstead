import { Stack } from 'expo-router';

import { TabStack } from '@/components/tab-stack';
import { useColors } from '@/constants/theme';

// Calendar and Body Weight always open with the Profile underneath, so back leads to it.
export const unstable_settings = { anchor: 'index' };

export default function ProfileLayout() {
  const c = useColors();
  return (
    <TabStack>
      <Stack.Screen name="index" options={{ title: 'Profile', headerShown: false }} />
      <Stack.Screen
        name="calendar"
        options={{
          title: 'Calendar',
          // Its streak and weekday rows sit under the header and don't scroll.
          headerLargeTitleEnabled: false,
          headerTransparent: false,
          headerStyle: { backgroundColor: c.background },
        }}
      />
      <Stack.Screen name="weight" options={{ title: 'Body Weight' }} />
    </TabStack>
  );
}
