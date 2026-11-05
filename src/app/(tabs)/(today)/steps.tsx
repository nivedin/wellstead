import { Stack } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { GoalDays, GoalRing, GoalWeek } from '@/components/goal';
import { spacing, useColors } from '@/constants/theme';
import { getSettings } from '@/db/settings';
import { useQuery } from '@/db/use-query';
import { startOfDay } from '@/lib/days';
import { stepsSource } from '@/lib/steps';
import { useNow } from '@/lib/use-now';
import { useSteps } from '@/lib/use-steps';

const format = (steps: number) => Math.round(steps).toLocaleString();

export default function StepsScreen() {
  const c = useColors();
  const today = startOfDay(useNow(true, 60_000));
  const settings = useQuery(getSettings, []);
  const steps = useSteps(today, 30);

  const header = <Stack.Screen options={{ title: 'Steps' }} />;
  if (!settings) return header;
  const goal = settings.step_goal;

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={steps.refreshing}
          onRefresh={steps.refresh}
          tintColor={c.accent}
          colors={[c.accentFill]}
        />
      }>
      {header}
      {steps.access === 'connected' && steps.days ? (
        <>
          <View style={styles.top}>
            <GoalRing today={steps.days[steps.days.length - 1].value} goal={goal} format={format} />
          </View>
          <GoalWeek days={steps.days.slice(-7)} goal={goal} format={format} />
          <GoalDays title="Last 30 Days" days={steps.days} goal={goal} format={format} />
        </>
      ) : (
        (steps.access === 'disconnected' || steps.access === 'install') && (
          <Button title={`Connect ${stepsSource}`} variant="tinted" onPress={steps.connect} />
        )
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl },
  top: { alignItems: 'center', paddingTop: spacing.sm },
});
