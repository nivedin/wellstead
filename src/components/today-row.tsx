import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { Ring } from '@/components/ring';
import { spacing, useColors } from '@/constants/theme';

const HEIGHT = 44;
const RING = 24;

/** How far today is toward a goal, 1 or more once it's met, and the goal as read after the value: "of 2.5 L". */
type Goal = { share: number; of: string };

type Props = {
  /** Today's water, as shown, and its goal; undefined until known. */
  water: { value: string; goal: Goal } | undefined;
  onWater: () => void;
  /** Adds a glass. */
  onGlass: () => void;
  /** Another amount. */
  onGlassLong: () => void;
  glassActions: {
    accessibilityActions: { name: string; label: string }[];
    onAccessibilityAction: (e: AccessibilityActionEvent) => void;
  };
  /** Today's steps or Connect, with their goal once connected; null when steps are off here, undefined until known. */
  steps: { value: string | undefined; goal?: Goal; onPress: () => void } | null;
  /** The latest weight, or Log Weight; undefined until known. */
  weight: { value: string; onPress: () => void } | undefined;
};

/**
 * Water, steps and weight in one row under the workout: each opens its page, and water takes a glass.
 * Water's and steps' icons sit in a ring that fills toward the day's goal.
 */
export function TodayRow({ water, onWater, onGlass, onGlassLong, glassActions, steps, weight }: Props) {
  const c = useColors();
  return (
    <View style={styles.row}>
      <View style={[styles.chip, styles.water, { backgroundColor: c.surface }]}>
        <Chip
          icon={{ ios: 'drop.fill', android: 'water_drop' }}
          value={water?.value}
          goal={water?.goal}
          label="Water"
          onPress={onWater}
          style={styles.waterLabel}
        />
        <PressScale
          accessibilityLabel="Add a Glass"
          onPress={onGlass}
          onLongPress={onGlassLong}
          {...glassActions}
          scale={0.9}
          style={[styles.glass, { backgroundColor: c.accentTint }]}>
          <Icon ios="plus" android="add" size={16} weight="bold" color={c.onTint} />
        </PressScale>
      </View>
      {steps !== null && (
        <View style={[styles.chip, { backgroundColor: c.surface }]}>
          <Chip
            icon={{ ios: 'figure.walk', android: 'directions_walk' }}
            value={steps?.value}
            goal={steps?.goal}
            label="Steps"
            onPress={steps?.onPress}
          />
        </View>
      )}
      <View style={[styles.chip, { backgroundColor: c.surface }]}>
        <Chip
          icon={{ ios: 'scalemass.fill', android: 'monitor_weight' }}
          value={weight?.value}
          label="Body Weight"
          onPress={weight?.onPress}
        />
      </View>
    </View>
  );
}

function Chip({
  icon,
  value,
  goal,
  label,
  onPress,
  style,
}: {
  icon: IconName;
  value: string | undefined;
  goal?: Goal;
  /** What a screen reader says before the value. */
  label: string;
  onPress: (() => void) | undefined;
  style?: object;
}): ReactNode {
  const c = useColors();
  const met = goal !== undefined && goal.share >= 1;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}${goal ? ` ${goal.of}` : ''}` : label}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.label, goal && styles.ringed, style, { opacity: pressed ? 0.6 : 1 }]}>
      {goal ? (
        <Ring progress={goal.share} size={RING} color={c.accent} track={c.track}>
          <Icon {...icon} size={12} color={met ? c.accent : c.textSecondary} />
        </Ring>
      ) : (
        <Icon {...icon} size={16} color={c.textSecondary} />
      )}
      <Text style={[styles.value, { color: c.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {value ?? ' '}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  chip: {
    flexGrow: 1,
    flexShrink: 1,
    height: HEIGHT,
    borderRadius: HEIGHT / 2,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
  },
  water: { paddingRight: 4 },
  // Each chip as wide as what it says, sharing what's left over, so none cuts its value short.
  label: {
    flexGrow: 1,
    flexShrink: 1,
    height: HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  // The ring is wider than an icon, so it sits closer to the chip's edge and to its value.
  ringed: { paddingLeft: 10 },
  waterLabel: { paddingRight: spacing.sm },
  value: { flexShrink: 1, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  glass: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
