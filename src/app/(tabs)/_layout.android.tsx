import { Tabs } from 'expo-router/js-tabs';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FetchingPill } from '@/components/fetching-pill';
import { Icon } from '@/components/icon';
import { WorkoutBar } from '@/components/workout-bar';
import { useColors } from '@/constants/theme';

/** Android's native tab bar is a fixed 80dp, too tall here. iOS keeps its native bar in `_layout.tsx`. */
export default function TabsLayout() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const barHeight = 52 + insets.bottom;

  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: false,
          animation: 'none',
          sceneStyle: { backgroundColor: c.background },
          tabBarActiveTintColor: c.accent,
          tabBarInactiveTintColor: c.textSecondary,
          tabBarLabelStyle: styles.label,
          tabBarStyle: {
            height: barHeight,
            backgroundColor: c.background,
            borderTopColor: c.separator,
            borderTopWidth: StyleSheet.hairlineWidth,
            elevation: 0,
          },
        }}>
        <Tabs.Screen
          name="(today)"
          options={{
            title: 'Today',
            tabBarIcon: ({ color }) => <Icon ios="sun.max.fill" android="wb_sunny" color={color} />,
          }}
        />
        <Tabs.Screen
          name="train"
          options={{
            title: 'Workout',
            tabBarIcon: ({ color }) => <Icon ios="dumbbell.fill" android="fitness_center" color={color} />,
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarIcon: ({ color }) => <Icon ios="person.fill" android="person" color={color} />,
          }}
        />
      </Tabs>
      <WorkoutBar tabBarHeight={barHeight} />
      <FetchingPill tabBarHeight={barHeight} />
    </>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 11, fontWeight: '600' },
});
