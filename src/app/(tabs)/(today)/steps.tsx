import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { GoalDays, GoalRing, GoalWeek } from '@/components/goal';
import { StepGoalMenu } from '@/components/goal-rows';
import { useWorkoutBarPadding } from '@/components/workout-bar';
import { spacing, useColors } from '@/constants/theme';
import { useSettings } from '@/db/use-query';
import { startOfDay } from '@/lib/days';
import { stepsSource } from '@/lib/steps';
import { useNow } from '@/lib/use-now';
import { useSteps } from '@/lib/use-steps';

const format = (steps: number) => Math.round(steps).toLocaleString();

export default function StepsScreen() {
  const c = useColors();
  const barPadding = useWorkoutBarPadding();
  const today = startOfDay(useNow(true, 60_000));
  const settings = useSettings();
  const steps = useSteps(today, 30);

  // Turned off here, or the system says they aren't connected. Until it has said, or if it couldn't,
  // the page keeps its ring.
  const connect =
    steps.access === 'disconnected' ||
    steps.access === 'install' ||
    (steps.access === undefined && settings?.health_connected === false);

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + barPadding }]}
      refreshControl={
        <RefreshControl
          refreshing={steps.refreshing}
          onRefresh={steps.refresh}
          tintColor={c.accent}
          colors={[c.accentFill]}
        />
      }>
      {connect && <Button title={`Connect ${stepsSource}`} variant="tinted" onPress={steps.connect} />}
      {settings && !connect && steps.access !== null && (
        <>
          <View style={styles.top}>
            <GoalRing
              today={steps.days?.[steps.days.length - 1].value}
              goal={settings.step_goal}
              format={format}
              wrapGoal={(line) => (
                <StepGoalMenu settings={settings} hitSlop={14}>
                  {line}
                </StepGoalMenu>
              )}
            />
          </View>
          {steps.days && (
            <>
              <GoalWeek days={steps.days.slice(-7)} goal={settings.step_goal} format={format} />
              <GoalDays title="Last 30 Days" days={steps.days} goal={settings.step_goal} format={format} />
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
  top: { alignItems: 'center', paddingTop: spacing.sm },
});
