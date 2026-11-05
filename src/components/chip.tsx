import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { spacing, useColors } from '@/constants/theme';

/** A pill that filters a list. Selected is filled with the accent. `icon` trails the title. */
export function Chip({
  title,
  selected,
  icon,
  onPress,
}: {
  title: string;
  selected: boolean;
  icon?: IconName;
  onPress?: () => void;
}) {
  const c = useColors();
  const body = (
    <View style={[styles.chip, { backgroundColor: selected ? c.accentFill : c.surface }]}>
      <Text style={[styles.title, { color: selected ? c.onAccent : c.text }]} numberOfLines={1}>
        {title}
      </Text>
      {icon && <Icon {...icon} size={16} color={selected ? c.onAccent : c.textSecondary} />}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}>
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    height: 34,
    borderRadius: 17,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  title: { fontSize: 15, fontWeight: '600' },
});
