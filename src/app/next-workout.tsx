import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LitBody } from '@/components/body/lit-body-view';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { spacing, useColors } from '@/constants/theme';
import { getExercisesInOrder, getTemplateExercises } from '@/db/recommend';
import { useQuery } from '@/db/use-query';
import { getLastTemplateSeconds, getWorkoutDetail } from '@/db/workouts';
import { toToday } from '@/lib/after-workout';
import { startOfDay, weekdayName, addDays } from '@/lib/days';
import { litWork } from '@/lib/lit-work';
import { riseIn } from '@/lib/motion';
import { plannedDay } from '@/lib/next-template';
import { workoutSize } from '@/lib/today';
import { formatHoursMinutes } from '@/lib/units';
import { useNow } from '@/lib/use-now';
import { useUpNext } from '@/lib/use-up-next';

/** After a workout, the last screen: tomorrow's workout, or Rest and the one after it. */
export default function NextWorkout() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  /** What the words leave for the body. */
  const [tall, setTall] = useState(0);
  const still = useReducedMotion();
  const { id } = useLocalSearchParams<{ id: string }>();
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const done = useQuery((db) => getWorkoutDetail(db, id), [id], { live: false });
  const pick = useUpNext(now, today);
  const templateId = pick?.template?.id ?? null;
  const planIds = pick?.plan?.exercise_ids ?? [];
  const next = useQuery(
    async (db) => ({
      exercises: templateId ? await getTemplateExercises(db, templateId) : await getExercisesInOrder(db, planIds),
      seconds: templateId ? await getLastTemplateSeconds(db, templateId) : null,
    }),
    [templateId, planIds],
  );

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      toToday();
      return true;
    });
    return () => sub.remove();
  }, []);

  // Nothing is planned or suggested, so there's nothing to show.
  const nothing = pick === null;
  useEffect(() => {
    if (nothing) toToday();
  }, [nothing]);

  if (!pick || !next || done === undefined) return <View style={[styles.screen, { backgroundColor: c.background }]} />;

  const name = pick.template?.name ?? pick.plan?.name ?? '';
  const away = pick.daysAway;
  const rest = away !== undefined && away > 1;
  const { exercises, seconds } = next;
  const work = rest ? litWork([]) : litWork(exercises);
  const when = rest ? 'Tomorrow' : away === undefined ? 'Up Next' : plannedDay(away, today);
  const what = rest ? 'Rest' : name;
  const line = rest
    ? `${name} on ${weekdayName(new Date(addDays(today, away)).getDay(), 'long')}`
    : workoutSize(exercises.length, exercises.reduce((sum, e) => sum + e.sets, 0), seconds);

  return (
    <View style={[styles.screen, { backgroundColor: c.background, paddingTop: insets.top + spacing.md }]}>
      <StatusBar style="auto" />
      {done?.ended_at != null && (
        <View style={styles.done}>
          <Icon ios="checkmark" android="check" size={18} weight="bold" color={c.accent} />
          <Text style={[styles.doneText, { color: c.text }]} numberOfLines={1}>
            {done.name} · {formatHoursMinutes((done.ended_at - done.started_at) / 1000)}
          </Text>
        </View>
      )}
      <View style={styles.body} onLayout={(e) => setTall(Math.floor(e.nativeEvent.layout.height))}>
        {tall > 0 && <LitBody work={work} width={width} height={tall} />}
      </View>
      <Animated.View entering={riseIn(20, still).duration(400).delay(150)} style={styles.words}>
        <Text style={[styles.when, { color: c.accent }]}>{when}</Text>
        <Text
          accessibilityRole="header"
          style={[styles.what, { color: c.text }]}
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.5}
          maxFontSizeMultiplier={1.1}>
          {what}
        </Text>
        {line && <Text style={[styles.line, { color: c.textSecondary }]}>{line}</Text>}
      </Animated.View>
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        <Button title="Done" onPress={toToday} style={styles.button} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  done: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg },
  doneText: { flexShrink: 1, fontSize: 17, fontWeight: '600' },
  body: { flex: 1, marginVertical: spacing.sm },
  words: { paddingHorizontal: spacing.lg, paddingBottom: 28 },
  when: { fontSize: 20, lineHeight: 26, fontWeight: '600' },
  what: { fontSize: 72, lineHeight: 78, fontWeight: '700', letterSpacing: -2 },
  line: { fontSize: 17, lineHeight: 24, marginTop: spacing.xs },
  footer: { paddingHorizontal: spacing.lg },
  button: { minHeight: 56 },
});
