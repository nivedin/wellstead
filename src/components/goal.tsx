import type { ReactElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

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
  /** Nothing has been read yet: the ring reads "–" over days that are still empty. */
  pending?: boolean;
};

/** Today against the goal as a ring, beside the week as bars. */
export function GoalProgress({ days, goal, format, unit, pending }: ProgressProps) {
  const c = useColors();
  const today = days[days.length - 1].value;
  return (
    <View style={styles.progress}>
      <Ring progress={today / goal} size={116} color={c.accent} track={c.accentTint}>
        {/* Sized to the ring, so they don't grow with the text size. */}
        <Text allowFontScaling={false} style={[styles.progressValue, { color: c.text }]}>
          {pending ? '–' : format(today)}
        </Text>
        <Text allowFontScaling={false} style={[styles.progressGoal, { color: c.textSecondary }]}>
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
  wrapGoal,
}: {
  /** Undefined until it's read: the ring is empty and reads "–". */
  today: number | undefined;
  goal: number;
  format: Format;
  unit?: string;
  /** Puts the goal inside what opens when it's tapped, such as a menu of goals. */
  wrapGoal?: (line: ReactElement) => ReactElement;
}) {
  const c = useColors();
  const line = (
    <View style={styles.ringGoalLine}>
      <Text allowFontScaling={false} style={[styles.ringGoal, { color: c.textSecondary }]}>
        / {format(goal)}
        {unit && ` ${unit}`}
      </Text>
      {wrapGoal && <Icon ios="chevron.down" android="expand_more" size={12} color={c.textSecondary} />}
    </View>
  );
  return (
    <Ring progress={(today ?? 0) / goal} size={200} color={c.accent} track={c.accentTint}>
      <Text allowFontScaling={false} style={[styles.ringValue, { color: c.text }]}>
        {today === undefined ? '–' : format(today)}
      </Text>
      {wrapGoal ? wrapGoal(line) : line}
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

/**
 * Each day's total, newest first, with a check where the goal was met. With `onOpen`, every day
 * before today opens.
 */
export function GoalDays({
  title,
  days,
  goal,
  format,
  unit,
  onOpen,
}: {
  title: string;
  /** Oldest first; the last is today. */
  days: Day[];
  goal: number;
  format: Format;
  unit?: string;
  onOpen?: (day: number) => void;
}) {
  const c = useColors();
  const today = days[days.length - 1].day;
  return (
    <View style={styles.section}>
      <Text style={[styles.title, { color: c.text }]}>{title}</Text>
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        {[...days].reverse().map(({ day, value }, i) => {
          const date = new Date(day).toLocaleDateString(undefined, {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          });
          const total = `${format(value)}${unit ? ` ${unit}` : ''}`;
          const met = value >= goal;
          const opens = onOpen && day !== today;
          const row = (
            <View
              style={[styles.row, i > 0 && { borderTopColor: c.separator, borderTopWidth: StyleSheet.hairlineWidth }]}>
              <Text style={[styles.date, { color: c.text }]}>{date}</Text>
              <Text style={[styles.value, { color: value > 0 ? c.text : c.textSecondary }]}>{total}</Text>
              <View style={styles.check}>
                {met && <Icon ios="checkmark" android="check" size={18} color={c.accent} />}
              </View>
              {onOpen && (
                <View style={styles.chevron}>
                  {opens && <Icon ios="chevron.right" android="chevron_right" size={14} color={c.textSecondary} />}
                </View>
              )}
            </View>
          );
          // One element a day, so a met day and a missed one read differently.
          const label = `${date}, ${total}${met ? ', Goal Met' : ''}`;
          return opens ? (
            <Pressable
              key={day}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => onOpen(day)}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
              {row}
            </Pressable>
          ) : (
            <View key={day} accessible accessibilityLabel={label}>
              {row}
            </View>
          );
        })}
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
  ringGoalLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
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
  chevron: { width: 14 },
});
