import { Tabs, type BottomTabNavigationOptions } from 'expo-router/js-tabs';
import { use } from 'react';
import { Easing, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FetchingPill } from '@/components/fetching-pill';
import { Icon } from '@/components/icon';
import { WorkoutBar } from '@/components/workout-bar';
import { useColors } from '@/constants/theme';
import { Trainer } from '@/lib/trainer';
import { tabBar } from '@/lib/window-insets';

/**
 * A hidden page's drawings are taken from it, and they're made again when it's back. So it comes back unseen, over the
 * page that's left, which stays whole till that's done. Then it's there at once. The wait is a timer of this thread's,
 * which goes by the frames that are drawn, so on a busy phone it's as long as it has to be.
 *
 * A page's `progress` goes from 1 or -1 to 0 as it comes, and back as it leaves.
 */
const handover: BottomTabNavigationOptions = {
  transitionSpec: { animation: 'timing', config: { delay: 30, duration: 80, easing: Easing.linear } },
  sceneStyleInterpolator: ({ current }) => ({
    sceneStyle: {
      opacity: current.progress.interpolate({ inputRange: [-1, -0.96, -0.95, 0.95, 0.96, 1], outputRange: [0, 0, 1, 1, 0, 0] }),
    },
  }),
};

/** Android's native tab bar is a fixed 80dp, too tall here. iOS keeps its native bar in `_layout.tsx`. */
export default function TabsLayout() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const barHeight = tabBar(insets.bottom);
  const trainer = use(Trainer);

  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: false,
          ...handover,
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
          name="clients"
          options={{
            title: 'Clients',
            href: trainer ? undefined : null,
            tabBarIcon: ({ color }) => <Icon ios="person.2.fill" android="group" color={color} />,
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
