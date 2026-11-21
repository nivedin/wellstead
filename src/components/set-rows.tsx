import { StyleSheet, Text, View, type ColorValue } from 'react-native';

import { Icon } from '@/components/icon';
import { GOLD } from '@/components/stat';
import { radius, spacing, useColors } from '@/constants/theme';
import type { ExerciseKind, SetTag, Unit, WorkoutSet } from '@/db/types';
import { formatSetWithUnit, setLabels } from '@/lib/set-format';

type RowSet = Pick<WorkoutSet, 'weight_kg' | 'reps' | 'seconds' | 'rpe'> & { tag: SetTag };

const columnTitle: Record<ExerciseKind, string> = {
  weight_reps: 'Weight & Reps',
  bodyweight_reps: 'Reps',
  duration: 'Time',
};

/** A finished exercise's sets as a striped table. `stripe` is the colour of every other row. */
export function SetRows<S extends RowSet>({
  sets,
  kind,
  unit,
  stripe,
  isRecord,
}: {
  sets: S[];
  kind: ExerciseKind;
  unit: Unit;
  stripe: ColorValue;
  isRecord?: (set: S) => boolean;
}) {
  const c = useColors();
  const labels = setLabels(sets);
  // Bodyweight work that carried weight, added or taken off by a machine, shows it.
  const weighed = kind === 'bodyweight_reps' && sets.some((set) => set.weight_kg);
  return (
    <>
      <View style={styles.row}>
        <Text style={[styles.columnTitle, styles.label, { color: c.textSecondary }]}>Set</Text>
        <Text style={[styles.columnTitle, { color: c.textSecondary }]}>
          {columnTitle[weighed ? 'weight_reps' : kind]}
        </Text>
      </View>
      {sets.map((set, i) => (
        <View key={i} style={[styles.row, styles.filled, i % 2 === 0 && { backgroundColor: stripe }]}>
          <Text
            style={[
              styles.label,
              styles.labelText,
              { color: set.tag === 'normal' ? c.text : set.tag === 'warmup' ? GOLD : c.accent },
            ]}>
            {labels[i]}
          </Text>
          <Text style={[styles.value, { color: c.text }]}>
            {formatSetWithUnit(set, kind, unit)}
            {set.rpe != null && <Text style={{ color: c.textSecondary }}> @{set.rpe}</Text>}
          </Text>
          {isRecord?.(set) && <Icon ios="trophy.fill" android="emoji_events" size={18} color={GOLD} />}
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  columnTitle: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.sm },
  filled: { minHeight: 36, borderRadius: radius.input },
  label: { width: 32 },
  labelText: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  value: { flex: 1, fontSize: 16, fontVariant: ['tabular-nums'] },
});
