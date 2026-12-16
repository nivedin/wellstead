import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { spacing, useColors } from '@/constants/theme';

/** A section's title with a figure on the right. With `onPress`, the row opens more and says so. */
export function SectionHeading({ title, detail, onPress }: { title: string; detail?: string; onPress?: () => void }) {
  const c = useColors();
  const row = (
    <View style={styles.row}>
      <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.right}>
        {detail !== undefined && (
          <Text style={[styles.detail, { color: c.textSecondary }]} numberOfLines={1}>
            {detail}
          </Text>
        )}
        {onPress && <Icon ios="chevron.right" android="chevron_right" size={14} color={c.textSecondary} />}
      </View>
    </View>
  );
  if (!onPress) return row;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail === undefined ? title : `${title}, ${detail}`}
      onPress={onPress}
      hitSlop={10}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      {row}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  title: { flexShrink: 1, fontSize: 20, fontWeight: '700' },
  right: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  detail: { flexShrink: 1, fontSize: 15, fontVariant: ['tabular-nums'] },
});
