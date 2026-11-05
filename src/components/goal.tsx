import { StyleSheet, Text, View } from 'react-native';

import { DayBars } from '@/components/day-bars';
import { Icon } from '@/components/icon';
import { Ring } from '@/components/ring';
import { Stat } from '@/components/stat';
import { radius, spacing, useColors } from '@/constants/theme';

type Day = { day: number; value: number };
type Format = (value: number) => string;

type ProgressProps = {
  /** The last 7 days, oldest first; the last is today. */
  days: { day: number; value: number }[];
  goal: number;
  /** How a value reads, e.g. "1,250" for 1250 ml. */
  format: (value: number) => string;
  /** After the goal, e.g. "ml". */
  unit?: string;
};

/** Today against the goal as a ring, beside the week as bars. */
export function GoalProgress({ days, goal, format, unit }: ProgressProps) {
  const c = useColors();
  const today = days[days.length - 1].value;
  return (
    <View style={styles.progress}>
      <Ring progress={today / goal} size={116} color={c.accent} track={c.accentTint}>
        <Text style={[styles.progressValue, { color: c.text }]}>{format(today)}</Text>
        <Text style={[styles.progressGoal, { color: c.textSecondary }]}>
          / {format(goal)}
          {unit && ` ${unit}`}
        </Text>
      </Ring>
      <DayBars days={days} goal={goal} />
    </View>
  );
}

/** Today's ring, large, with what it reads as. */
export function GoalRing({
  today,
  goal,
  format,
  unit,
}: {
  today: number;
  goal: number;
  format: Format;
  unit?: string;
}) {
  const c = useColors();
  return (
    <Ring progress={today / goal} size={200} color={c.accent} track={c.accentTint}>
      <Text style={[styles.ringValue, { color: c.text }]}>{format(today)}</Text>
      <Text style={[styles.ringGoal, { color: c.textSecondary }]}>
        / {format(goal)}
        {unit && ` ${unit}`}
      </Text>
    </Ring>
  );
}

/** The last 7 days as bars, with their average and how many met the goal. */
export function GoalWeek({ days, goal, format, unit }: { days: Day[]; goal: number; format: Format; unit?: string }) {
  const c = useColors();
  const average = days.reduce((sum, d) => sum + d.value, 0) / days.length;
  const met = days.filter((d) => d.value >= goal).length;
  return (
    <View style={styles.section}>
      <Text style={[styles.title, { color: c.text }]}>Last 7 Days</Text>
      <View style={[styles.card, styles.week, { backgroundColor: c.surface }]}>
        <View style={styles.stats}>
          <Stat style={styles.stat} label="Average" value={`${format(average)}${unit ? ` ${unit}` : ''}`} />
          <Stat style={styles.stat} label="Days at Goal" value={`${met} of ${days.length}`} />
        </View>
        <DayBars days={days} goal={goal} />
      </View>
    </View>
  );
}

/** Each day's total, newest first, with a check where the goal was met. */
export function GoalDays({
  title,
  days,
  goal,
  format,
  unit,
}: {
  title: string;
  days: Day[];
  goal: number;
  format: Format;
  unit?: string;
}) {
  const c = useColors();
  return (
    <View style={styles.section}>
      <Text style={[styles.title, { color: c.text }]}>{title}</Text>
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        {[...days].reverse().map(({ day, value }, i) => (
          <View
            key={day}
            style={[styles.row, i > 0 && { borderTopColor: c.separator, borderTopWidth: StyleSheet.hairlineWidth }]}>
            <Text style={[styles.date, { color: c.text }]}>
              {new Date(day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
            </Text>
            <Text style={[styles.value, { color: value > 0 ? c.text : c.textSecondary }]}>
              {format(value)}
              {unit && ` ${unit}`}
            </Text>
            <View style={styles.check}>
              {value >= goal && <Icon ios="checkmark" android="check" size={18} color={c.accent} />}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  progress: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  progressValue: { fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  progressGoal: { fontSize: 13, fontVariant: ['tabular-nums'] },
  ringValue: { fontSize: 40, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  ringGoal: { fontSize: 16, fontVariant: ['tabular-nums'] },
  section: { gap: spacing.sm },
  title: { fontSize: 20, fontWeight: '700' },
  card: { borderRadius: radius.group, borderCurve: 'continuous', paddingHorizontal: spacing.md },
  week: { paddingVertical: spacing.md, gap: spacing.lg },
  stats: { flexDirection: 'row' },
  stat: { width: '50%' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: spacing.sm },
  date: { flex: 1, fontSize: 16 },
  value: { fontSize: 16, fontVariant: ['tabular-nums'] },
  check: { width: 18 },
});
