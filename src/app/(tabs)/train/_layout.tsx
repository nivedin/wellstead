import { Stack } from 'expo-router';

import { TabStack } from '@/components/tab-stack';

export default function TrainLayout() {
  return (
    <TabStack>
      <Stack.Screen name="index" options={{ title: 'Workout' }} />
    </TabStack>
  );
}
