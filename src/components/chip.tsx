import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { radius, spacing, useColors } from '@/constants/theme';
import { fadeIn, fadeOut } from '@/lib/motion';

/**
 * A pill that filters a list, or is one of a few to pick from. Selected is filled with the accent.
 * `lead` sits before the title, `icon` after it, and `sheet` is for one on a sheet.
 */
export function Chip({
  title,
  selected,
  lead,
  icon,
  sheet,
  maxFontSizeMultiplier,
  onPress,
}: {
  title: string;
  selected: boolean;
  lead?: IconName;
  icon?: IconName;
  sheet?: boolean;
  /** How far its title follows the text size. */
  maxFontSizeMultiplier?: number;
  onPress?: () => void;
}) {
  const c = useColors();
  const body = (
    <View style={[styles.chip, { backgroundColor: sheet ? c.sheetGroup : c.surface }]}>
      {selected && (
        <Animated.View
          entering={fadeIn(150)}
          exiting={fadeOut(120)}
          style={[StyleSheet.absoluteFill, { backgroundColor: c.accentFill }]}
        />
      )}
      {lead && <Icon {...lead} size={16} color={selected ? c.onAccent : c.textSecondary} />}
      <Text
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        style={[styles.title, { color: selected ? c.onAccent : c.text }]}
        numberOfLines={1}>
        {title}
      </Text>
      {icon && <Icon {...icon} size={16} color={selected ? c.onAccent : c.textSecondary} />}
    </View>
  );
  if (!onPress) return body;
  return (
    <PressScale accessibilityState={{ selected }} hitSlop={{ top: 5, bottom: 5 }} onPress={onPress} scale={0.95}>
      {body}
    </PressScale>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 34,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    overflow: 'hidden',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  title: { fontSize: 15, fontWeight: '600' },
});
