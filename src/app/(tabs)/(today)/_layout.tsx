import { Stack } from 'expo-router';

import { TabStack } from '@/components/tab-stack';

export default function TodayLayout() {
  return (
    <TabStack>
      <Stack.Screen name="index" options={{ title: 'Today' }} />
    </TabStack>
  );
}
