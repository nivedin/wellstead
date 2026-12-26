import { router, useIsFocused } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedReaction, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { usePaper } from '@/components/one/paper';
import { StatusBarCover, useTabPagePadding } from '@/components/tab-page';
import { Lifts } from '@/components/tabs/lifts';
import { EDGE, HEADING_SCALE, Section, words } from '@/components/tabs/parts';
import { SelfHero } from '@/components/tabs/self-hero';
import { HeadButton, TabHead } from '@/components/tabs/tab-head';
import { Thread } from '@/components/tabs/thread';
import { YearStuds } from '@/components/tabs/year';
import { listBodyWeight } from '@/db/body-weight';
import { listLifts } from '@/db/lifts';
import { getMuscleLog } from '@/db/recommend';
import { getPlannedNames } from '@/db/schedule';
import type { BodyWeight, Unit } from '@/db/types';
import { useQuery, useSettings, workoutTables } from '@/db/use-query';
import { listTrainingLog } from '@/db/workouts';
import { setRange } from '@/lib/ai-protocol';
import { addDays, recentDay, startOfDay, startOfWeek } from '@/lib/days';
import { fadeIn } from '@/lib/motion';
import { muscleProgress } from '@/lib/muscle-progress';
import { fitSelf } from '@/lib/tabs/fit';
import { countByMonth, daysTrained, plannedAhead, startOfMonth, workoutsByDay, yearMonths } from '@/lib/training';
import { formatWeight } from '@/lib/units';
import { useNow } from '@/lib/use-now';
import { changeWindow, formatWeightChange, weightChange } from '@/lib/weight-change';
import { useTabRoom, useWindowInsets } from '@/lib/window-insets';

/** How far back the lifts go. */
const LIFT_WEEKS = 4;
/** Days the change of weight is over, as on its own page. */
const DAYS = 30;

const openMonth = (month: number) => router.push({ pathname: '/profile/calendar', params: { month: String(month) } });

export default function ProfileTab() {
  const paper = usePaper();
  const insets = useWindowInsets();
  const { width } = useWindowDimensions();
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const focused = useIsFocused();
  const settings = useSettings();
  const log = useQuery(listTrainingLog, [], { tables: workoutTables, paused: !focused });
  const planned = useQuery(getPlannedNames, [], { tables: ['schedule', 'template'], paused: !focused });
  const muscles = useQuery((db) => getMuscleLog(db, addDays(today, -28)), [today], { tables: workoutTables, paused: !focused });
  const since = addDays(today, 1 - 7 * LIFT_WEEKS);
  const lifts = useQuery((db) => listLifts(db, since, addDays(today, -6)), [today], { tables: workoutTables, paused: !focused });
  const weights = useQuery(listBodyWeight, [], { tables: ['body_weight'], paused: !focused });
  const pagePadding = useTabPagePadding();
  const { room, onLayout } = useTabRoom();
  const fit = fitSelf(width, room, insets.top);
  // The body waits for the first time the tab's opened, then stays.
  const [opened, setOpened] = useState(focused);
  if (focused && !opened) setOpened(true);

  const goal = settings?.training_goal;
  const week = useMemo(
    () => (muscles && goal ? { progress: muscleProgress(muscles, goal, now), range: setRange[goal], now } : undefined),
    [muscles, goal, now],
  );
  const byDay = useMemo(() => workoutsByDay(log ?? []), [log]);
  const ahead = useMemo(() => plannedAhead(planned ?? new Map(), byDay, today), [planned, byDay, today]);
  const counts = useMemo(() => countByMonth(log ?? []), [log]);
  const months = useMemo(() => yearMonths(today), [today]);
  const totals = useMemo(
    () =>
      log && planned
        ? {
            workouts: log.length,
            trained: daysTrained(log, startOfWeek(today)).size,
            planned: planned.size,
            hours: log.reduce((sum, e) => sum + (e.ended_at - e.started_at), 0) / 3_600_000,
          }
        : undefined,
    [log, planned, today],
  );

  const scrolled = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => scrolled.set(e.contentOffset.y));
  const [covered, setCovered] = useState(false);
  useAnimatedReaction(
    () => scrolled.get() > 4,
    (is, was) => {
      if (is !== was) scheduleOnRN(setCovered, is);
    },
  );

  if (!settings) return null;

  const year = new Date(today).getFullYear();
  const thisYear = months.reduce((sum, month) => sum + (counts.get(month) ?? 0), 0);

  return (
    <View style={[styles.page, { backgroundColor: paper.page }]} onLayout={onLayout}>
      <Animated.ScrollView contentContainerStyle={{ paddingBottom: pagePadding }} scrollEventThrottle={16} onScroll={onScroll}>
        <SelfHero fit={fit} week={week} totals={totals} opened={opened} />
        <TabHead title={settings.name || 'Profile'} top={insets.top}>
          <HeadButton icon={{ ios: 'gearshape', android: 'settings' }} label="Settings" onPress={() => router.push('/settings')} />
        </TabHead>

        {log && planned && lifts && weights && (
          <Animated.View entering={fadeIn(200)}>
            {lifts.length > 0 && (
              <Section title="Lifts" detail={`Est. 1RM, ${LIFT_WEEKS} weeks`} style={styles.lifts}>
                <Lifts lifts={lifts} start={since} end={now} unit={settings.unit} />
              </Section>
            )}
            <Section
              title={String(year)}
              detail={`${thisYear} ${thisYear === 1 ? 'workout' : 'workouts'}`}
              onPress={() => router.push('/profile/calendar')}>
              <YearStuds
                months={months}
                today={today}
                trained={byDay}
                planned={ahead}
                counts={counts}
                first={startOfMonth(log[0]?.started_at ?? today)}
                width={width - 2 * EDGE}
                onPick={openMonth}
              />
            </Section>
            <Section title="Body Weight" onPress={() => router.push('/profile/weight')}>
              <Weight entries={weights} unit={settings.unit} today={today} width={width - 2 * EDGE} />
            </Section>
          </Animated.View>
        )}
      </Animated.ScrollView>
      <StatusBarCover shown={covered} />
    </View>
  );
}

/** The latest weigh-in, and how it got there. */
function Weight({ entries, unit, today, width }: { entries: BodyWeight[]; unit: Unit; today: number; width: number }) {
  const paper = usePaper();
  const [latest] = entries;
  const line = useMemo(() => changeWindow(entries, DAYS).map((e) => ({ at: e.logged_at, value: e.kg })), [entries]);
  if (!latest) return null;
  const change = weightChange(entries, DAYS);
  const detail = change != null ? `${formatWeightChange(change, unit)} in ${DAYS} days` : recentDay(latest.logged_at, today);
  const figure = formatWeight(latest.kg, unit);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${figure} ${unit}, ${detail}`}
      onPress={() => router.push('/profile/weight')}
      style={({ pressed }) => pressed && styles.pressed}>
      <Text numberOfLines={1} maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, { color: paper.dim }]}>
        <Text style={[styles.figure, { color: paper.ink }]}>{figure}</Text> {unit}
      </Text>
      <Text style={[words.text, { color: paper.dim }]}>
        {detail}
      </Text>
      {line.length > 1 && (
        <Thread points={line} start={line[0].at} end={latest.logged_at} width={width} height={74} style={styles.line} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  lifts: { marginTop: 40 },
  pressed: { opacity: 0.55 },
  figure: { fontSize: 46, lineHeight: 50, fontWeight: '700', letterSpacing: -1.6 },
  line: { marginTop: 14 },
});
