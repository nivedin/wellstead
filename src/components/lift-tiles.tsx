import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { PressScale } from '@/components/press-scale';
import { Sparkline } from '@/components/sparkline';
import { radius, spacing, useColors } from '@/constants/theme';
import type { Lift } from '@/db/lifts';
import type { Unit } from '@/db/types';
import { withoutEquipment } from '@/lib/labels';
import { toDisplayWeight } from '@/lib/units';

/** An estimate is no finer than the whole kilogram or pound. */
const whole = (kg: number, unit: Unit) => Math.round(toDisplayWeight(kg, unit));

const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${-value}` : '0');

/** Each lift's estimated 1RM from `start` to `end`, two to a row. A tile opens its exercise. */
export function LiftTiles({ lifts, start, end, unit }: { lifts: Lift[]; start: number; end: number; unit: Unit }) {
  const short = lifts.map((lift) => withoutEquipment(lift.name));
  // Two lifts of one name, like a barbell and a dumbbell bench, keep their equipment.
  const names = lifts.map((lift, i) => (short.filter((name) => name === short[i]).length > 1 ? lift.name : short[i]));
  const rows = Array.from({ length: Math.ceil(lifts.length / 2) }, (_, i) => [i * 2, i * 2 + 1]);

  return (
    <View style={styles.rows}>
      {rows.map((row) => (
        <View key={row[0]} style={styles.row}>
          {row.map((i) =>
            lifts[i] ? (
              <LiftTile key={lifts[i].exercise_id} lift={lifts[i]} name={names[i]} start={start} end={end} unit={unit} />
            ) : (
              <View key="empty" style={styles.tile} />
            ),
          )}
        </View>
      ))}
    </View>
  );
}

function LiftTile({ lift, name, start, end, unit }: { lift: Lift; name: string; start: number; end: number; unit: Unit }) {
  const c = useColors();
  const first = whole(lift.sessions[0].e1rm, unit);
  const last = whole(lift.sessions[lift.sessions.length - 1].e1rm, unit);
  const change = `${signed(last - first)} ${unit}${lift.newBest ? ' · New Best' : ''}`;

  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${last} ${unit}, ${change}`}
      onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: lift.exercise_id } })}
      style={[styles.tile, { backgroundColor: c.surface }]}>
      <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
        {name}
      </Text>
      <Text style={[styles.value, { color: c.text }]} numberOfLines={1}>
        {last} {unit}
      </Text>
      <Text
        style={[styles.change, { color: last > first || lift.newBest ? c.onTint : c.textSecondary }]}
        numberOfLines={1}>
        {change}
      </Text>
      <View style={styles.line}>
        <Sparkline
          points={lift.sessions.map((s) => ({ at: s.at, value: s.e1rm }))}
          start={start}
          end={end}
          color={c.accent}
          height={36}
        />
      </View>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  rows: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  tile: { flex: 1, padding: spacing.md, borderRadius: radius.group, borderCurve: 'continuous' },
  name: { fontSize: 15, fontWeight: '600' },
  value: { marginTop: 2, fontSize: 24, fontWeight: '700', fontVariant: ['tabular-nums'] },
  change: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  line: { marginTop: 10 },
});
