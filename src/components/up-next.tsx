import { StyleSheet, Text, View } from 'react-native';

import { GrainyGradient } from '@/components/grainy-gradient';
import { PressScale } from '@/components/press-scale';
import { CardGradient } from '@/components/template-deck';
import { radius, spacing, useColors } from '@/constants/theme';
import type { TemplateSummary } from '@/db/templates';
import { formatDuration } from '@/lib/units';
import { useNow } from '@/lib/use-now';

type Props = {
  /** The workout in progress, if any; it takes the place of the suggestion. */
  active: { name: string; started_at: number } | null;
  /** The template due next, with its place in the deck for its colours. */
  next: { template: TemplateSummary; index: number } | null;
  /** When the schedule has it planned, such as "Today" or "Friday". */
  when?: string;
  onPress: () => void;
};

/** The workout to do now: the one in progress, the template due next, or an empty one. */
export function UpNext({ active, next, when = 'Up Next', onPress }: Props) {
  const c = useColors();
  const now = useNow(!!active);

  const label = active ? formatDuration((now - active.started_at) / 1000) : next ? when : null;
  const name = active?.name ?? next?.template.name ?? 'Empty Workout';
  const exercises = active ? null : next?.template.exercise_names;

  return (
    <PressScale onPress={onPress} accessibilityLabel={`${active ? 'Resume' : 'Start'} ${name}`} style={styles.card}>
      {next && !active ? <CardGradient index={next.index} /> : <GrainyGradient still />}
      <View style={styles.text}>
        {label && <Text style={[styles.label, active && styles.clock]}>{label}</Text>}
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        {exercises && (
          <Text style={styles.exercises} numberOfLines={1}>
            {exercises}
          </Text>
        )}
      </View>
      <View style={styles.button}>
        <Text style={[styles.buttonText, { color: c.accentFill }]}>{active ? 'Resume' : 'Start'}</Text>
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
  clock: { fontVariant: ['tabular-nums'] },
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
