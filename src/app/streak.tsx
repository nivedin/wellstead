import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { BarPicture } from '@/components/bar/bar-picture';
import { Icon } from '@/components/icon';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { Page, PageScroll, usePage } from '@/components/page/page';
import { EDGE, HEADING_SCALE, Row, Section, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import { getSchedule } from '@/db/schedule';
import { getStreak, getWeekWorkouts, streakTables } from '@/db/streak';
import { listTemplates } from '@/db/templates';
import { useDb } from '@/db/use-db';
import { useActiveWorkout, useQuery } from '@/db/use-query';
import { addDays, startOfDay, startOfWeek, weekdayName } from '@/lib/days';
import { openWorkout } from '@/lib/open-workout';
import { barLoad, milestonePlates, streakHeadline, weekRows, type Streak } from '@/lib/streak';
import { startPick, useBegin } from '@/lib/use-begin';
import { useNow } from '@/lib/use-now';
import { useUpNext } from '@/lib/use-up-next';

/** The streak: the bar, the next step with what starts it, this week's workouts, and the plates earned to keep. */
export default function StreakScreen() {
  const now = useNow(true, 60_000);
  const today = startOfDay(now);
  const monday = startOfWeek(today);
  const streak = useQuery((db) => getStreak(db, Date.now()), [today], { tables: streakTables, keep: true });
  const workouts = useQuery((db) => getWeekWorkouts(db, monday), [monday], { tables: streakTables });
  const schedule = useQuery(getSchedule, [], { tables: ['schedule'] });
  const templates = useQuery(listTemplates, [], { tables: ['template', 'template_exercise', 'template_set'] });
  const active = useActiveWorkout();
  const pick = useUpNext(now, today);
  const begin = useBegin();
  const db = useDb();

  if (!streak || !workouts || !schedule || !templates || active === undefined || pick === undefined)
    return <Page title="" />;

  const { number, unit } = streakHeadline(streak);
  const planned = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).flatMap((day) => {
    const template = templates.find((t) => t.id === schedule.get(new Date(day).getDay()));
    return template ? [{ day, template_id: template.id, name: template.name }] : [];
  });
  // One a day is the plan; after it, Today has the rest.
  const trained = workouts.some((w) => startOfDay(w.at) === today);
  const next = active ? (
    <GoButton kind="on" title="Continue Workout" onPress={() => openWorkout(db)} />
  ) : trained ? undefined : (
    <GoButton
      kind="start"
      title={`Start ${pick?.template?.name ?? pick?.plan?.name ?? 'Workout'}`}
      onPress={() => begin(startPick(pick))}
    />
  );
  return (
    <Page title={`${number} ${unit}`} foot={next}>
      <Kept streak={streak} rows={weekRows(workouts, planned, today, streak.complete)} />
    </Page>
  );
}

const MEDAL = 116;
/** The bar's picture starts so far up under the page's bar. */
const UNDER = 14;

function Kept({ streak, rows }: { streak: Streak; rows: ReturnType<typeof weekRows> }) {
  const c = useColors();
  const paper = usePaper();
  const { width } = useWindowDimensions();
  const { bar, headed } = usePage();
  const { number, unit, line } = streakHeadline(streak);
  const tall = Math.min(width * 0.95, 420);
  return (
    <PageScroll from="top" showsVerticalScrollIndicator={false}>
      <BarPicture what={barLoad(streak)} width={width} height={tall} style={{ marginTop: bar - UNDER }} />
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={`${number} ${unit}, ${line}`}
        onLayout={({ nativeEvent: { layout } }) => headed.set(layout.y + layout.height)}
        style={styles.headline}>
        <View style={styles.count}>
          <Text allowFontScaling={false} style={[styles.number, { color: paper.ink }]}>
            {number}
          </Text>
          <Text allowFontScaling={false} style={[styles.unit, { color: paper.ink }]}>
            {unit}
          </Text>
        </View>
        <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.line, { color: c.accent }]}>
          {line}
        </Text>
      </View>

      {rows.length > 0 && (
        <Section wide title="This Week">
          {rows.map((row, i) => {
            const day = new Date(row.day).getDay();
            return (
              <Row
                key={i}
                label={`${weekdayName(day, 'long')}, ${row.name}${row.done ? ', done' : ''}`}
                style={styles.day}>
                <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, styles.weekday, { color: paper.dim }]}>
                  {weekdayName(day)}
                </Text>
                <Text style={[words.text, words.strong, styles.name, { color: paper.ink }]}>{row.name}</Text>
                {row.done && <Icon ios="checkmark" android="check" size={18} weight="bold" color={c.accent} />}
              </Row>
            );
          })}
        </Section>
      )}

      <Section wide title="Plates">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.along}
          contentContainerStyle={styles.plates}>
          {milestonePlates(streak).map((plate) => (
            <View key={plate.weeks} accessible style={styles.plate}>
              <BarPicture
                what={{ medal: plate.weeks }}
                width={MEDAL}
                height={MEDAL}
                style={!plate.earned && styles.ahead}
              />
              <Text
                maxFontSizeMultiplier={HEADING_SCALE}
                numberOfLines={1}
                style={[words.text, words.strong, styles.weeks, { color: paper.ink }]}>
                {plate.weeks} weeks
              </Text>
              <Text
                maxFontSizeMultiplier={HEADING_SCALE}
                numberOfLines={1}
                style={[words.small, { color: plate.earned ? c.accent : paper.dim }]}>
                {plate.earned ? 'Earned' : `${plate.toGo} to go`}
              </Text>
            </View>
          ))}
        </ScrollView>
      </Section>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  headline: { paddingHorizontal: EDGE },
  count: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  number: { fontSize: 128, lineHeight: 132, fontWeight: '700', letterSpacing: -5, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 34, fontWeight: '700', letterSpacing: -0.5 },
  line: { fontSize: 20, lineHeight: 26, fontWeight: '600' },
  day: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  weekday: { minWidth: 48 },
  name: { flex: 1 },
  along: { marginHorizontal: -EDGE },
  plates: { paddingHorizontal: EDGE, gap: 14 },
  plate: { width: MEDAL, alignItems: 'center' },
  ahead: { opacity: 0.45 },
  weeks: { marginTop: 10 },
});
