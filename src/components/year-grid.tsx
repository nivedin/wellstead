import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, useColors } from '@/constants/theme';
import { monthWeeks, startOfMonth } from '@/lib/training';

/** Every month gets six weeks, so the months in a row stand level. */
const WEEKS = 6;

const RING = 1.5;

type Days = { has: (day: number) => boolean };

/**
 * A year as small months of dots, three or four to a row. A trained day is filled with the accent,
 * this week's planned days still to come are ringed, and today is ringed in the text colour. Months
 * before the first workout and after this one are faint and can't be picked.
 */
export function YearGrid({
  months,
  columns,
  today,
  trained,
  planned,
  counts,
  first,
  chosen,
  onPick,
}: {
  /** The first of each month, as local midnights. */
  months: number[];
  columns: 3 | 4;
  today: number;
  /** Local midnights with a workout. */
  trained: Days;
  planned: Days;
  /** Workouts by the first of the month. */
  counts: Map<number, number>;
  /** The first of the month of the first workout. */
  first: number;
  chosen?: number;
  onPick: (month: number) => void;
}) {
  const small = columns === 4;
  const thisMonth = startOfMonth(today);
  const rows: number[][] = [];
  for (let i = 0; i < months.length; i += columns) rows.push(months.slice(i, i + columns));
  return (
    <View style={small ? styles.gridSmall : styles.grid}>
      {rows.map((row) => (
        <View key={row[0]} style={small ? styles.rowSmall : styles.row}>
          {row.map((month) => (
            <MiniMonth
              key={month}
              month={month}
              today={today}
              trained={trained}
              planned={planned}
              count={counts.get(month) ?? 0}
              open={month >= first && month <= thisMonth}
              chosen={month === chosen}
              small={small}
              onPick={onPick}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const MiniMonth = memo(function MiniMonth({
  month,
  today,
  trained,
  planned,
  count,
  open,
  chosen,
  small,
  onPick,
}: {
  month: number;
  today: number;
  trained: Days;
  planned: Days;
  count: number;
  open: boolean;
  chosen: boolean;
  small: boolean;
  onPick: (month: number) => void;
}) {
  const c = useColors();
  const weeks = monthWeeks(month);
  while (weeks.length < WEEKS) weeks.push(Array<null>(7).fill(null));
  const date = new Date(month);
  const name = small ? styles.nameSmall : styles.name;

  // A day without a workout is a small dot, so a year of them reads as rest rather than misses.
  const look = (day: number) => {
    if (trained.has(day)) return [styles.mark, { backgroundColor: c.accent }, day === today && { borderWidth: RING, borderColor: c.text }];
    if (day === today) return [styles.mark, { borderWidth: RING, borderColor: c.text }];
    if (planned.has(day)) return [styles.mark, { borderWidth: RING, borderColor: c.textSecondary }];
    return [styles.rest, { backgroundColor: c.textSecondary, opacity: day > today ? 0.18 : 0.35 }];
  };
  const workouts = count === 0 ? 'no workouts' : `${count} ${count === 1 ? 'workout' : 'workouts'}`;

  return (
    <Pressable
      disabled={!open}
      onPress={() => onPick(month)}
      accessibilityRole="button"
      accessibilityLabel={`${date.toLocaleDateString(undefined, { month: 'long' })}, ${workouts}`}
      accessibilityState={{ selected: chosen }}
      // A month before the first workout or still to come holds nothing to hear.
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      style={({ pressed }) => [
        small ? styles.monthSmall : styles.month,
        chosen && { backgroundColor: c.surface },
        { opacity: open ? (pressed ? 0.6 : 1) : 0.45 },
      ]}>
      <View style={styles.label}>
        <Text
          style={[name, { color: month === startOfMonth(today) ? c.accent : c.text }]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}>
          {date.toLocaleDateString(undefined, { month: 'short' })}
        </Text>
        {count > 0 && (
          <Text style={[name, styles.count, { color: c.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {count}
          </Text>
        )}
      </View>
      <View style={small ? styles.weeksSmall : styles.weeks}>
        {weeks.map((week, i) => (
          <View key={i} style={small ? styles.weekSmall : styles.week}>
            {week.map((day, j) => (
              <View key={j} style={styles.day}>
                {day !== null && <View style={look(day)} />}
              </View>
            ))}
          </View>
        ))}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  grid: { gap: 6 },
  row: { flexDirection: 'row', gap: 6 },
  gridSmall: { gap: 14 },
  rowSmall: { flexDirection: 'row', gap: 12 },
  month: {
    flex: 1,
    paddingTop: 8,
    paddingHorizontal: 8,
    paddingBottom: 10,
    gap: 8,
    borderRadius: radius.group,
    borderCurve: 'continuous',
  },
  monthSmall: { flex: 1, gap: 6 },
  label: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 4 },
  name: { flexShrink: 1, fontSize: 13, fontWeight: '600' },
  nameSmall: { flexShrink: 1, fontSize: 12, fontWeight: '600' },
  count: { fontVariant: ['tabular-nums'] },
  weeks: { gap: 4 },
  week: { flexDirection: 'row', gap: 4 },
  weeksSmall: { gap: 2.5 },
  weekSmall: { flexDirection: 'row', gap: 2.5 },
  day: { flex: 1, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  mark: { width: '100%', height: '100%', borderRadius: radius.pill },
  rest: { width: '40%', height: '40%', borderRadius: radius.pill },
});
