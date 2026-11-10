import { NativeTabs } from 'expo-router/native-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FetchingPill } from '@/components/fetching-pill';
import { WorkoutBar } from '@/components/workout-bar';
import { useColors } from '@/constants/theme';

// Android has its own bar in `_layout.android.tsx`.
// The tab pages run under the status bar and pad themselves, so they opt out of the automatic insets.
export default function TabsLayout() {
  const c = useColors();
  const insets = useSafeAreaInsets();

  return (
    <>
      <NativeTabs tintColor={c.accent} backgroundColor={c.background}>
        <NativeTabs.Trigger name="(today)" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="sun.max.fill" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="train" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Label>Workout</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="dumbbell.fill" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="profile" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="person.fill" />
        </NativeTabs.Trigger>
      </NativeTabs>
      <WorkoutBar tabBarHeight={49 + insets.bottom} />
      <FetchingPill tabBarHeight={49 + insets.bottom} />
    </>
  );
}
