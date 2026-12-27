import { Stack } from 'expo-router';

import { TabStack } from '@/components/tab-stack';

// A finished workout's page opens with the Workout tab underneath, so back leads to the list.
export const unstable_settings = { anchor: 'index' };

export default function TrainLayout() {
  return (
    <TabStack>
      <Stack.Screen name="index" options={{ title: 'Workout' }} />
      {/* Back from anywhere on the page, as iOS 26 has it, would take the drags of its body and its line. */}
      <Stack.Screen name="history/[id]" options={{ fullScreenGestureEnabled: false }} />
    </TabStack>
  );
}
