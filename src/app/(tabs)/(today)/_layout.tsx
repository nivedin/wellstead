import { Stack } from 'expo-router';

import { TabStack } from '@/components/tab-stack';
import { formatDay } from '@/lib/days';

// Water, Steps and Body Weight always open with Today underneath, so back leads to it.
export const unstable_settings = { anchor: 'index' };

/** Water opened on a day before today is titled by that day. */
function waterTitle(params: object | undefined): string {
  const day = Number((params as { day?: string } | undefined)?.day);
  return day > 0 ? formatDay(day, Date.now()) : 'Water';
}

export default function TodayLayout() {
  return (
    <TabStack>
      <Stack.Screen name="index" options={{ title: 'Today', headerShown: false }} />
      <Stack.Screen name="water" options={({ route }) => ({ title: waterTitle(route.params) })} />
      <Stack.Screen name="steps" options={{ title: 'Steps' }} />
      <Stack.Screen name="weight" options={{ title: 'Body Weight' }} />
    </TabStack>
  );
}
