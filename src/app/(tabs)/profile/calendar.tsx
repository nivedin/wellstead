import * as Haptics from 'expo-haptics';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { DayRow } from '@/components/page/day-row';
import { Page, PageHeading, PageScroll, usePage } from '@/components/page/page';
import { Fact, Quiet } from '@/components/page/parts';
import { EDGE, HEADING_SCALE, RoundButton, Section, words } from '@/components/tabs/parts';
import { YearStuds } from '@/components/tabs/year';
import { useColors } from '@/constants/theme';
import { getPlannedNames } from '@/db/schedule';
import type { Unit } from '@/db/types';
import { useQuery, useSettings, workoutTables } from '@/db/use-query';
import { listHistory, type WorkoutSummary } from '@/db/workouts';
import { startOfDay } from '@/lib/days';
import { fadeIn } from '@/lib/motion';
import { addMonths, countByMonth, monthGains, monthTotals, plannedAhead, startOfMonth, yearMonths } from '@/lib/training';
import { formatHoursMinutes, toDisplayWeight } from '@/lib/units';
import { useNow } from '@/lib/use-now';

const seconds = (w: WorkoutSummary) => ((w.ended_at ?? w.started_at) - w.started_at) / 1000;
const inUnit = (kg: number, unit: Unit) => Math.round(toDisplayWeight(kg, unit)).toLocaleString();
const plus = (gain: number | null, show: (n: number) => string) => (gain === null ? undefined : `+${show(gain)}`);

/** A year of months, and the chosen month's totals and workouts. */
export default function CalendarScreen() {
  const today = startOfDay(useNow(true, 60_000));
  const focused = useIsFocused();
  const settings = useSettings();
  const history = useQuery(listHistory, [], { tables: workoutTables, paused: !focused });
  const planned = useQuery(getPlannedNames, [], { tables: ['schedule', 'template'], paused: !focused });
  // Profile's year opens on the month tapped there.
  const { month } = useLocalSearchParams<{ month?: string }>();
  const [picked, setPicked] = useState(() => startOfMonth(Number(month) || today));

  if (!settings || !history || !planned) return <Page tabbed title="" />;

  const thisMonth = startOfMonth(today);
  // Newest first, so the first workout is last.
  const first = startOfMonth(history.length > 0 ? history[history.length - 1].started_at : today);
  // A month that can't be chosen, from before the first workout or since deleted, gives way to the nearest that can.
  const chosen = Math.min(Math.max(picked, first), thisMonth);
  const year = new Date(chosen).getFullYear();
  return (
    <Page tabbed title={String(year)}>
      <Year {...{ history, planned, today, first, chosen, year }} unit={settings.unit} onPick={setPicked} />
    </Page>
  );
}

type Props = {
  /** Newest first. */
  history: WorkoutSummary[];
  planned: Map<number, string>;
  today: number;
  /** The month of the first workout. */
  first: number;
  chosen: number;
  year: number;
  unit: Unit;
  onPick: (month: number) => void;
};

/** What a month came to starts so far over the foot of the page, at least, once it's chosen. */
const CLEAR = 16;

function Year({ history, planned, today, first, chosen, year, unit, onPick }: Props) {
  const paper = usePaper();
  const { width } = useWindowDimensions();
  const { bottom, scroll } = usePage();
  const trained = useMemo(() => new Set(history.map((w) => startOfDay(w.started_at))), [history]);
  const ahead = useMemo(() => plannedAhead(planned, trained, today), [planned, trained, today]);
  const counts = useMemo(() => countByMonth(history), [history]);
  const months = useMemo(() => yearMonths(chosen), [chosen]);

  const thisMonth = startOfMonth(today);
  const firstYear = new Date(first).getFullYear();
  const thisYear = new Date(today).getFullYear();
  const inYear = history.filter((w) => new Date(w.started_at).getFullYear() === year);
  const yearSeconds = inYear.reduce((sum, w) => sum + seconds(w), 0);
  const summary = [
    `${inYear.length} ${inYear.length === 1 ? 'workout' : 'workouts'}`,
    yearSeconds > 0 && formatHoursMinutes(yearSeconds),
  ]
    .filter(Boolean)
    .join(' · ');

  // On a low screen the month's own part is under its foot, where nothing would be seen to come of choosing one.
  const page = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const high = useRef(0);
  const shown = useRef(0);
  const pick = (to: number) => {
    Haptics.selectionAsync();
    onPick(to);
    const under = shown.current + CLEAR - (high.current - bottom);
    if (under > scroll.get()) page.current?.scrollTo({ y: under });
  };

  // This month in this year; another year opens on its last month with a workout.
  const goToYear = (to: number) => {
    const open = yearMonths(new Date(to, 0, 1).getTime()).filter((m) => m >= first && m <= thisMonth);
    if (open.length === 0) return;
    Haptics.selectionAsync();
    onPick(to === thisYear ? thisMonth : (open.findLast((m) => counts.has(m)) ?? open[open.length - 1]));
  };

  return (
    <PageScroll ref={page} onLayout={(e) => (high.current = e.nativeEvent.layout.height)}>
      <View>
        <PageHeading title={String(year)}>
          <Text style={[words.text, { color: paper.dim }]}>{summary}</Text>
        </PageHeading>
        {firstYear < thisYear && (
          <View style={styles.years}>
            <RoundButton
              size={ROUND}
              icon={{ ios: 'chevron.left', android: 'chevron_left' }}
              label={String(year - 1)}
              disabled={year <= firstYear}
              onPress={() => goToYear(year - 1)}
            />
            <RoundButton
              size={ROUND}
              icon={{ ios: 'chevron.right', android: 'chevron_right' }}
              label={String(year + 1)}
              disabled={year >= thisYear}
              onPress={() => goToYear(year + 1)}
            />
          </View>
        )}
      </View>
      <View style={styles.year}>
        <YearStuds
          large
          months={months}
          today={today}
          trained={trained}
          planned={ahead}
          counts={counts}
          first={first}
          chosen={chosen}
          width={width - 2 * EDGE}
          onPick={pick}
        />
      </View>
      <LayoutAnimationConfig skipEntering>
        <Animated.View
          key={chosen}
          entering={fadeIn(150)}
          onLayout={(e) => (shown.current = e.nativeEvent.layout.y + FIGURES)}>
          <Month history={history} month={chosen} unit={unit} />
        </Animated.View>
      </LayoutAnimationConfig>
    </PageScroll>
  );
}

/** What the month came to against the one before, and its workouts. */
function Month({ history, month, unit }: { history: WorkoutSummary[]; month: number; unit: Unit }) {
  const totals = monthTotals(history, month);
  const gains = monthGains(totals, monthTotals(history, addMonths(month, -1)));
  const workouts = history.filter((w) => w.started_at >= month && w.started_at < addMonths(month, 1));
  const volume = (kg: number) => `${inUnit(kg, unit)} ${unit}`;
  const time = formatHoursMinutes(totals.seconds);
  return (
    <Section wide title={new Date(month).toLocaleDateString(undefined, { month: 'long' })} style={styles.month}>
      <View style={styles.totals}>
        <Total label="Workouts" said={String(totals.workouts)} gain={plus(gains.workouts, String)}>
          {totals.workouts}
        </Total>
        <Total label="Time" said={time} gain={plus(gains.seconds, formatHoursMinutes)}>
          {time.replace(/min$/, '')}
          {time.endsWith('min') && <Quiet>min</Quiet>}
        </Total>
        <Total label="Volume" said={volume(totals.volumeKg)} gain={plus(gains.volumeKg, volume)}>
          {inUnit(totals.volumeKg, unit)}
          <Quiet>{` ${unit}`}</Quiet>
        </Total>
        <Total label="New Bests" said={String(totals.bests)} gain={plus(gains.bests, String)}>
          {totals.bests}
        </Total>
      </View>
      {workouts.length > 0 && (
        <View style={styles.rows}>
          {workouts.map((w) => (
            <WorkoutRow key={w.id} workout={w} unit={unit} />
          ))}
        </View>
      )}
    </Section>
  );
}

type TotalProps = { label: string; said: string; gain?: string; children: React.ReactNode };

/** One of the month's totals, with what it gained on the month before. */
function Total({ label, said, gain, children }: TotalProps) {
  const c = useColors();
  const paper = usePaper();
  return (
    <View accessible accessibilityLabel={[label, said, gain].filter(Boolean).join(', ')} style={styles.total}>
      <Fact>{children}</Fact>
      <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, { color: paper.ink }]}>
        {label}
        {gain && <Text style={{ color: c.accent }}>{` ${gain}`}</Text>}
      </Text>
    </View>
  );
}

function WorkoutRow({ workout: w, unit }: { workout: WorkoutSummary; unit: Unit }) {
  const c = useColors();
  const large = useWindowDimensions().fontScale > 1.25;
  const detail = [formatHoursMinutes(seconds(w)), w.volume_kg > 0 && `${inUnit(w.volume_kg, unit)} ${unit}`].filter(Boolean).join(' · ');
  const bests = w.record_count === 0 ? null : w.record_count === 1 ? 'New Best' : `${w.record_count} New Bests`;
  const day = new Date(w.started_at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <DayRow
      at={w.started_at}
      under="weekday"
      label={[day, w.name, detail, bests].filter(Boolean).join(', ')}
      title={w.name}
      detail={large && bests ? `${detail} · ${bests}` : detail}
      onPress={() => router.push({ pathname: '/profile/workout/[id]', params: { id: w.id } })}>
      {bests && !large && (
        <Text numberOfLines={1} style={[words.small, styles.bests, { color: c.accent }]}>
          {bests}
        </Text>
      )}
    </DayRow>
  );
}

/** A month's name and its first figures, which are what's to be seen of it. */
const FIGURES = 52 + 34 + 18 + 62;
const ROUND = 44;

const styles = StyleSheet.create({
  years: { position: 'absolute', top: -2, right: EDGE, flexDirection: 'row', gap: 8 },
  year: { marginTop: 26, paddingHorizontal: EDGE },
  month: { marginTop: 52 },
  totals: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 28 },
  total: { width: '50%', paddingRight: 14 },
  rows: { marginTop: 30 },
  bests: { alignSelf: 'center' },
});
