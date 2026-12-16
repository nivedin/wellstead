import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { StyleSheet, Text, View, type ColorValue, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { spacing, useColors } from '@/constants/theme';
import { addDays, startOfWeek } from '@/lib/days';
import type { WeekDay } from '@/lib/today';

const NODE = 32;
const RING = 3;
// From 12 o'clock round, just under a full turn: from a quarter mark, Skia can reduce 360° to a point.
const ring = Skia.PathBuilder.Make()
  .addArc({ x: RING / 2, y: RING / 2, width: NODE - RING, height: NODE - RING }, -90, 359.9)
  .build();

const said: Record<WeekDay, string> = {
  done: 'Trained',
  today: 'Today',
  next: 'Planned',
  rest: 'Rest Day',
  restToday: 'Today, Rest Day',
  restNext: 'Rest Day',
  none: '',
};

type Props = {
  today: number;
  /** Undefined until known, while the path keeps its place. */
  days: WeekDay[] | undefined;
  count: string | null | undefined;
  /** The share of a running workout's sets done: today's node fills as a ring. */
  progress?: number;
};

/** This week as seven nodes on a line, Monday first: trained, today, planned and rest days. */
export function WeekPath({ today, days, count, progress }: Props) {
  const c = useColors();
  const monday = startOfWeek(today);

  return (
    <View>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>
          This Week
        </Text>
        {count && <Text style={[styles.count, { color: c.textSecondary }]}>{count}</Text>}
      </View>
      <View style={styles.path}>
        <View style={[styles.line, { backgroundColor: c.track }]} />
        {Array.from({ length: 7 }, (_, i) => {
          const date = new Date(addDays(monday, i));
          const day = days?.[i];
          const isToday = addDays(monday, i) === today;
          return (
            <View
              key={i}
              accessible
              accessibilityLabel={[date.toLocaleDateString(undefined, { weekday: 'long' }), day && said[day]]
                .filter(Boolean)
                .join(', ')}
              style={styles.day}>
              {day ? <Node day={day} progress={isToday ? progress : undefined} /> : <View style={styles.node} />}
              <Text
                style={[
                  styles.letter,
                  isToday ? { color: c.accent, fontWeight: '700' } : { color: c.textSecondary, fontWeight: '500' },
                ]}>
                {date.toLocaleDateString(undefined, { weekday: 'narrow' })}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function Node({ day, progress }: { day: WeekDay; progress?: number }) {
  const c = useColors();
  // Each node is a disc of the page's colour, so the line stops at its edge, with its layers on top.
  const layer = (style: ViewStyle) => <View style={[StyleSheet.absoluteFill, styles.round, style]} />;
  const moon = (color: ColorValue) => <Icon ios="moon.fill" android="bedtime" size={14} color={color} />;
  const dot = <View style={[styles.dot, { backgroundColor: c.accent }]} />;
  // A workout under way today, rest day or not: its ring fills as sets are done.
  const live = progress !== undefined && (day === 'today' || day === 'restToday');

  return (
    <View style={[styles.node, { backgroundColor: day === 'restNext' ? c.surface : c.background }]}>
      {day === 'done' && (
        <>
          {layer({ backgroundColor: c.accent })}
          <Icon ios="checkmark" android="check" size={15} weight="bold" color={c.onPageAccent} />
        </>
      )}
      {live && (
        <Canvas style={StyleSheet.absoluteFill}>
          <Path path={ring} style="stroke" strokeWidth={RING} color={c.track} />
          <Path path={ring} style="stroke" strokeWidth={RING} strokeCap="round" color={c.accent} end={progress} />
        </Canvas>
      )}
      {day === 'today' && !live && layer({ borderWidth: 2, borderColor: c.accent })}
      {(day === 'today' || live) && dot}
      {(day === 'rest' || (day === 'restToday' && !live)) && layer({ backgroundColor: c.track })}
      {day === 'restToday' && !live && layer({ borderWidth: 2, borderColor: c.accent })}
      {(day === 'rest' || (day === 'restToday' && !live)) && moon(c.accent)}
      {day === 'restNext' && <View style={styles.muted}>{moon(c.textSecondary)}</View>}
      {day === 'next' && layer({ borderWidth: 1.5, borderColor: c.textSecondary, opacity: 0.6 })}
      {day === 'none' && layer({ borderWidth: 1, borderColor: c.track })}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xs,
  },
  title: { fontSize: 20, lineHeight: 24, fontWeight: '700' },
  count: { fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  path: { flexDirection: 'row', marginTop: 12 },
  // From the first node's centre to the last's: each day is a seventh of the width.
  line: { position: 'absolute', top: NODE / 2 - 1, left: `${100 / 14}%`, right: `${100 / 14}%`, height: 2 },
  day: { flex: 1, alignItems: 'center', gap: 6 },
  node: { width: NODE, height: NODE, borderRadius: NODE / 2, alignItems: 'center', justifyContent: 'center' },
  round: { borderRadius: NODE / 2 },
  muted: { opacity: 0.6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  letter: { fontSize: 12, lineHeight: 14 },
});
