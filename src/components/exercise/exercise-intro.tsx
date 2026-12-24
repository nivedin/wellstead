import { StyleSheet, Text, View } from 'react-native';

import { radius, spacing, useColors } from '@/constants/theme';
import { muscleLabel } from '@/lib/labels';
import type { WorkedMuscle } from '@/lib/muscle-progress';

/** The exercise's name, the muscles it works (helpers lighter) and its cues, numbered. */
export function ExerciseIntro({
  name,
  worked,
  cues,
  detail,
}: {
  name: string;
  worked: WorkedMuscle[];
  cues: readonly string[] | null;
  /** Shown under the name when there are no muscles to show: its equipment and measure. */
  detail: string;
}) {
  const c = useColors();
  const most = worked[0]?.sets ?? 1;
  return (
    <View>
      <Text accessibilityRole="header" style={[styles.name, { color: c.text }]}>
        {name}
      </Text>
      {worked.length > 0 ? (
        <View accessibilityLabel={`Muscles: ${worked.map((w) => muscleLabel[w.muscle]).join(', ')}`} style={styles.chips}>
          {worked.map((w) => (
            <View key={w.muscle} style={[styles.chip, { backgroundColor: c.surface }]}>
              <View style={[styles.dot, { backgroundColor: c.accent, opacity: w.sets >= most ? 1 : 0.55 }]} />
              <Text style={[styles.chipText, { color: c.text }]}>{muscleLabel[w.muscle]}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={[styles.detail, { color: c.textSecondary }]}>{detail}</Text>
      )}
      {cues && (
        <View style={styles.cues}>
          {cues.map((cue, i) => (
            <View key={cue} style={styles.cue} accessible accessibilityLabel={`${i + 1}. ${cue}`}>
              <View style={[styles.number, { backgroundColor: c.surface }]}>
                <Text style={[styles.numberText, { color: c.accent }]}>{i + 1}</Text>
              </View>
              <Text style={[styles.cueText, { color: c.text }]}>{cue}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.3 },
  detail: { marginTop: spacing.xs, fontSize: 15 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: 12 },
  chip: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: { width: 9, height: 9, borderRadius: 4.5 },
  chipText: { fontSize: 14, fontWeight: '600' },
  cues: { marginTop: 22, gap: 14 },
  cue: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  number: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  numberText: { fontSize: 15, fontWeight: '700' },
  cueText: { flex: 1, fontSize: 17, lineHeight: 22 },
});
