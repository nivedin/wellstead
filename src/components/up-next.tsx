import { StyleSheet, Text, View } from 'react-native';

import { GrainyGradient } from '@/components/grainy-gradient';
import { PressScale } from '@/components/press-scale';
import { radius, spacing, useColors } from '@/constants/theme';
import type { TemplateSummary } from '@/db/templates';
import { namesWithoutEquipment } from '@/lib/labels';

type Props = {
  /** The template or planned workout due next. */
  next: Pick<TemplateSummary, 'name' | 'exercise_names'> | null;
  /** When the schedule has it planned, such as "Today" or "Friday". */
  when?: string;
  /** Why this one, in a few words. */
  reason?: string;
  onPress: () => void;
};

/** The workout to do now: what's due next, or an empty one. */
export function UpNext({ next, when = 'Up Next', reason, onPress }: Props) {
  const c = useColors();
  const name = next?.name ?? 'Empty Workout';
  const exercises = namesWithoutEquipment(next?.exercise_names);

  return (
    <PressScale
      onPress={onPress}
      accessibilityLabel={reason ? `Start ${name}. ${reason}` : `Start ${name}`}
      style={styles.card}>
      <GrainyGradient still />
      <View style={styles.text}>
        {next && <Text style={styles.label}>{when}</Text>}
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        {exercises && (
          <Text style={styles.exercises} numberOfLines={1}>
            {exercises}
          </Text>
        )}
      </View>
      <View style={styles.footer}>
        {reason && (
          <Text style={styles.reason} numberOfLines={2}>
            {reason}
          </Text>
        )}
        <View style={styles.button}>
          <Text style={[styles.buttonText, { color: c.accentFill }]}>Start</Text>
        </View>
      </View>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 132,
    borderRadius: radius.group,
    borderCurve: 'continuous',
    overflow: 'hidden',
    padding: spacing.md,
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  text: { gap: 2 },
  label: { color: 'rgba(255, 255, 255, 0.75)', fontSize: 13, fontWeight: '600' },
  name: { color: '#FFFFFF', fontSize: 22, fontWeight: '700', letterSpacing: -0.2 },
  exercises: { color: 'rgba(255, 255, 255, 0.75)', fontSize: 14 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.md },
  // The gradient's palest light sits behind this line: the shadow keeps it readable there.
  reason: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    textShadowColor: 'rgba(0, 0, 0, 0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  button: {
    height: 36,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: 16, fontWeight: '700' },
});
