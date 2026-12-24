import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { GOLD } from '@/components/stat';
import { spacing, useColors } from '@/constants/theme';
import type { ExerciseKind, Unit } from '@/db/types';
import { setsLine, type AllTime, type StatSession } from '@/lib/exercise-stats';
import { useSheetParams } from '@/lib/sheet-route';
import { formatHoursMinutes, toDisplayWeight } from '@/lib/units';

import { Card, Heading, Label, shortDay } from './section';

/** Sessions the page shows before All Sessions. */
const SHOWN = 4;

/** A workout's sets of the exercise as one row, which opens the workout. */
export function SessionRow({
  session,
  kind,
  unit,
  record,
  first,
}: {
  session: StatSession;
  kind: ExerciseKind;
  unit: Unit;
  record: boolean;
  first: boolean;
}) {
  const c = useColors();
  const sheet = useSheetParams();
  const line = setsLine(session.sets, kind, unit);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${shortDay(session.at)}, ${session.workout_name}, ${line}${record ? ', Record' : ''}`}
      onPress={() => router.push({ pathname: '/history/[id]', params: { id: session.workout_id, ...sheet } })}
      style={({ pressed }) => [
        styles.row,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator },
        pressed && { backgroundColor: c.inset },
      ]}>
      <View style={styles.rowText}>
        <Text style={[styles.day, { color: c.text }]} numberOfLines={1}>
          {shortDay(session.at)}
          <Text style={[styles.workout, { color: c.textSecondary }]}> · {session.workout_name}</Text>
        </Text>
        <Text style={[styles.sets, { color: c.textSecondary }]}>{line}</Text>
      </View>
      {record && <Icon ios="trophy.fill" android="emoji_events" size={18} color={GOLD} />}
      <Icon ios="chevron.right" android="chevron_right" size={14} color={c.textSecondary} />
    </Pressable>
  );
}

/** The last few workouts with the exercise, newest first, then the way to every one. */
export function HistorySection({
  exerciseId,
  sessions,
  records,
  kind,
  unit,
}: {
  exerciseId: string;
  /** Newest first. */
  sessions: StatSession[];
  records: Set<string>;
  kind: ExerciseKind;
  unit: Unit;
}) {
  const c = useColors();
  const sheet = useSheetParams();
  if (sessions.length === 0) return null;
  return (
    <View style={styles.section}>
      <Heading title="History" />
      <Card style={styles.card}>
        {sessions.slice(0, SHOWN).map((s, i) => (
          <SessionRow
            key={s.workout_id}
            session={s}
            kind={kind}
            unit={unit}
            record={records.has(s.workout_id)}
            first={i === 0}
          />
        ))}
        {sessions.length > SHOWN && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`All Sessions, ${sessions.length}`}
            onPress={() => router.push({ pathname: '/exercise-sessions/[id]', params: { id: exerciseId, ...sheet } })}
            style={({ pressed }) => [
              styles.all,
              { borderTopColor: c.separator },
              pressed && { backgroundColor: c.inset },
            ]}>
            <Text style={[styles.allText, { color: c.text }]}>All Sessions</Text>
            <Text style={[styles.allCount, { color: c.textSecondary }]}>{sessions.length}</Text>
            <Icon ios="chevron.right" android="chevron_right" size={14} color={c.textSecondary} />
          </Pressable>
        )}
      </Card>
    </View>
  );
}

/** Totals since the first time, three to a row. */
export function AllTimeSection({ totals, kind, unit }: { totals: AllTime; kind: ExerciseKind; unit: Unit }) {
  const c = useColors();
  const cells: [string, string, string?][] = [
    ['Sessions', totals.sessions.toLocaleString()],
    ['Sets', totals.sets.toLocaleString()],
    kind === 'duration'
      ? ['Time', formatHoursMinutes(totals.seconds)]
      : ['Reps', totals.reps.toLocaleString()],
    ...(kind === 'weight_reps'
      ? [['Volume', Math.round(toDisplayWeight(totals.volume, unit)).toLocaleString(), unit] as [string, string, string]]
      : []),
    ['First', new Date(totals.first).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })],
    ['Per Week', (Math.round(totals.perWeek * 10) / 10).toFixed(1)],
  ];
  const rows = Array.from({ length: Math.ceil(cells.length / 3) }, (_, i) => cells.slice(i * 3, i * 3 + 3));
  return (
    <View style={styles.section}>
      <Heading title="All Time" />
      <Card style={styles.card}>
        {rows.map((row, r) => (
          <View
            key={r}
            style={[styles.totalsRow, r > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator }]}>
            {row.map(([label, value, suffix], i) => (
              <View
                key={label}
                accessible
                accessibilityLabel={`${label}, ${value}${suffix ? ` ${suffix}` : ''}`}
                style={[
                  styles.total,
                  i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.separator },
                ]}>
                <Label>{label}</Label>
                <Text style={[styles.totalValue, { color: c.text }]} numberOfLines={1} adjustsFontSizeToFit>
                  {value}
                  {suffix ? <Text style={[styles.totalUnit, { color: c.textSecondary }]}> {suffix}</Text> : null}
                </Text>
              </View>
            ))}
            {Array.from({ length: 3 - row.length }, (_, i) => (
              <View key={`gap${i}`} style={styles.total} />
            ))}
          </View>
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  card: { overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  rowText: { flex: 1, minWidth: 0 },
  day: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  workout: { fontWeight: '400' },
  sets: { fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  all: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  allText: { flex: 1, fontSize: 17 },
  allCount: { fontSize: 17, fontVariant: ['tabular-nums'] },
  totalsRow: { flexDirection: 'row' },
  total: { flex: 1, padding: 14 },
  totalValue: { marginTop: spacing.xs, fontSize: 20, lineHeight: 26, fontWeight: '600', fontVariant: ['tabular-nums'] },
  totalUnit: { fontSize: 13, fontWeight: '500' },
});
