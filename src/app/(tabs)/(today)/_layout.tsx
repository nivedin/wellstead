import { Stack } from 'expo-router';

import { TabStack } from '@/components/tab-stack';

// Water, Steps and Body Weight always open with Today underneath, so back leads to it.
export const unstable_settings = { anchor: 'index' };

export default function TodayLayout() {
  return (
    <TabStack>
      <Stack.Screen name="index" options={{ title: 'Today', headerShown: false }} />
      <Stack.Screen name="water" options={{ title: 'Water' }} />
      <Stack.Screen name="steps" options={{ title: 'Steps' }} />
      <Stack.Screen name="weight" options={{ title: 'Body Weight' }} />
    </TabStack>
  );
}
