import { Stack } from 'expo-router';

import { TabStack } from '@/components/tab-stack';

// Calendar always opens with the Profile underneath, so back leads to it.
export const unstable_settings = { anchor: 'index' };

export default function ProfileLayout() {
  return (
    <TabStack>
      <Stack.Screen name="index" options={{ title: 'Profile' }} />
      <Stack.Screen name="calendar" options={{ title: 'Calendar' }} />
      {/* Back from anywhere on the page, as iOS 26 has it, would take the drags of its body and its line. */}
      <Stack.Screen name="workout/[id]" options={{ fullScreenGestureEnabled: false }} />
    </TabStack>
  );
}
