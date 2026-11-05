import { NativeTabs } from 'expo-router/native-tabs';

import { useColors } from '@/constants/theme';

export default function TabsLayout() {
  const c = useColors();
  // Both tab pages run under the status bar and pad themselves. Android's option would also lift the tab bar's inset.
  const ownInsets = process.env.EXPO_OS === 'ios';

  return (
    <NativeTabs tintColor={c.accent} backgroundColor={c.background} indicatorColor={c.accentTint}>
      <NativeTabs.Trigger name="(today)" disableAutomaticContentInsets={ownInsets}>
        <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="sun.max.fill" md="wb_sunny" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="train" disableAutomaticContentInsets={ownInsets}>
        <NativeTabs.Trigger.Label>Workout</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="dumbbell.fill" md="fitness_center" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
