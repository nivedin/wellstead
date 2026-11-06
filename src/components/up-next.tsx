import { StyleSheet, Text, View } from 'react-native';

import { GrainyGradient } from '@/components/grainy-gradient';
import { PressScale } from '@/components/press-scale';
import { radius, spacing, useColors } from '@/constants/theme';
import type { TemplateSummary } from '@/db/templates';

type Props = {
  /** The template due next. */
  next: TemplateSummary | null;
  /** When the schedule has it planned, such as "Today" or "Friday". */
  when?: string;
  onPress: () => void;
};

/** The workout to do now: the template due next, or an empty one. */
export function UpNext({ next, when = 'Up Next', onPress }: Props) {
  const c = useColors();
  const name = next?.name ?? 'Empty Workout';

  return (
    <PressScale onPress={onPress} accessibilityLabel={`Start ${name}`} style={styles.card}>
      <GrainyGradient still />
      <View style={styles.text}>
        {next && <Text style={styles.label}>{when}</Text>}
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        {next?.exercise_names && (
          <Text style={styles.exercises} numberOfLines={1}>
            {next.exercise_names}
          </Text>
        )}
      </View>
      <View style={styles.button}>
        <Text style={[styles.buttonText, { color: c.accentFill }]}>Start</Text>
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
  button: {
    alignSelf: 'flex-end',
    height: 36,
    paddingHorizontal: spacing.lg,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: 16, fontWeight: '700' },
});
