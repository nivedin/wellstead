import { router, useIsFocused } from 'expo-router';
import { useMemo, type ComponentProps } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';

import { Glides, glideTo, useLanded } from '@/components/glide/glide';
import { useHeading } from '@/components/glide/to-page';
import { titled } from '@/components/glide/to-workout';
import { usePaper } from '@/components/one/paper';
import { BarButton, Page, PageScroll, usePage } from '@/components/page/page';
import { Lifts } from '@/components/tabs/lifts';
import { EDGE, Section } from '@/components/tabs/parts';
import { SelfHero } from '@/components/tabs/self-hero';
import { WeighIns } from '@/components/tabs/weigh-ins';
import { YearStuds } from '@/components/tabs/year';
import { useWorkoutBarPadding } from '@/components/workout-bar';
import { listBodyWeight } from '@/db/body-weight';
import { listLifts } from '@/db/lifts';
import { getMuscleLog } from '@/db/recommend';
import { getPlannedNames } from '@/db/schedule';
import { useQuery, useSettings, workoutTables } from '@/db/use-query';
import { listTrainingLog } from '@/db/workouts';
import { setRange } from '@/lib/ai-protocol';
import { addDays, startOfDay, startOfWeek } from '@/lib/days';
import { fadeIn } from '@/lib/motion';
import { muscleProgress } from '@/lib/muscle-progress';
import { fitSelf } from '@/lib/tabs/fit';
import { countByMonth, plannedAhead, startOfMonth, weekWorkouts, workoutsByDay, yearMonths } from '@/lib/training';
import { useNow } from '@/lib/use-now';

/** How far back the lifts go. */
const LIFT_WEEKS = 4;

const openWeight = () => router.push('/weight');

/** You: every workout so far on the body that did them, your lifts, your year and your weight. */
export default function ProfileScreen() {
  const paper = usePaper();
  const { width } = useWindowDimensions();
  const heading = useHeading();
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
            week: weekWorkouts(log, startOfWeek(today)).length,
            planned: planned.size,
            hours: log.reduce((sum, e) => sum + (e.ended_at - e.started_at), 0) / 3_600_000,
          }
        : undefined,
    [log, planned, today],
  );

  if (!settings) return <Page title="" />;

  const year = new Date(today).getFullYear();
  const thisYear = months.reduce((sum, month) => sum + (counts.get(month) ?? 0), 0);

  const openYear = (month?: number) =>
    glideTo(
      { pathname: '/profile/calendar', params: month === undefined ? {} : { month: String(month) } },
      { name: { from: 'year', ...heading(String(year)) } },
    );

  const name = settings.name || 'Profile';
  return (
    <Page
      title={name}
      running
      along={
        <Glides as="who" style={styles.who}>
          {titled(name, paper.ink)}
        </Glides>
      }
      actions={
        <BarButton icon={{ ios: 'gearshape', android: 'settings' }} label="Settings" onPress={() => router.push('/settings')} />
      }>
      {week && totals && (
        <PageScroll from="top" showsVerticalScrollIndicator={false}>
          <First week={week} totals={totals} />

          {log && planned && lifts && weights && (
            <Animated.View entering={fadeIn(200)}>
              {lifts.length > 0 && (
                <Section wide title="Lifts" detail={`${LIFT_WEEKS} weeks`}>
                  <Lifts lifts={lifts} unit={settings.unit} today={today} width={width - 2 * EDGE} />
                </Section>
              )}
              <Section
                wide
                title={String(year)}
                detail={`${thisYear} ${thisYear === 1 ? 'workout' : 'workouts'}`}
                as="year"
                onPress={() => openYear()}>
                <YearStuds
                  months={months}
                  today={today}
                  trained={byDay}
                  planned={ahead}
                  counts={counts}
                  first={startOfMonth(log[0]?.started_at ?? today)}
                  width={width - 2 * EDGE}
                  onPick={openYear}
                />
              </Section>
              <Section wide title="Body Weight" onPress={openWeight}>
                <WeighIns entries={weights} unit={settings.unit} today={today} width={width - 2 * EDGE} onLog={openWeight} />
              </Section>
            </Animated.View>
          )}
        </PageScroll>
      )}
    </Page>
  );
}

/** What fills the page before it's scrolled. */
function First(its: Pick<ComponentProps<typeof SelfHero>, 'week' | 'totals'>) {
  const { width } = useWindowDimensions();
  const { top, bottom, tall } = usePage();
  // A workout in progress floats over it.
  const bar = useWorkoutBarPadding();
  const full = fitSelf(width, tall - bottom, top, tall);
  const fit = bar > 0 ? fitSelf(width, tall - bottom - bar, top, tall) : full;
  // The body is made once the page is there, so that nothing holds its coming up.
  const landed = useLanded();
  return <SelfHero fit={fit} full={full} opened={landed} {...its} />;
}

const styles = StyleSheet.create({
  // As far from the side as a workout's name is from it.
  who: { alignSelf: 'flex-start', maxWidth: '100%', marginLeft: -12 },
});
