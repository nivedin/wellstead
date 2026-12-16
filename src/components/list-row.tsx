import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { radius, spacing, useColors } from '@/constants/theme';

/** Rows on one rounded card. */
export function ListGroup({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useColors();
  return <View style={[styles.group, { backgroundColor: c.surface }, style]}>{children}</View>;
}

/**
 * A row of a `ListGroup` that opens something: `lead` on the left, then the row's content, ruled off
 * from the row above from where the content starts. A chevron ends it, unless a figure does.
 */
export function ListRow({
  lead,
  children,
  first,
  label,
  onPress,
  chevron = true,
  compact = false,
}: {
  lead?: ReactNode;
  children: ReactNode;
  first: boolean;
  label: string;
  onPress: () => void;
  chevron?: boolean;
  /** One line of content. */
  compact?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.inset }]}>
      {lead}
      <View
        style={[
          styles.body,
          compact && styles.compact,
          !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator },
        ]}>
        {children}
        {chevron && <Icon ios="chevron.right" android="chevron_right" size={14} color={c.textSecondary} />}
      </View>
    </Pressable>
  );
}

/** A day as a row's lead: its weekday over its date, "FRI" over "18". */
export function DayLead({ at }: { at: number }) {
  const c = useColors();
  const day = new Date(at);
  return (
    <View style={styles.day}>
      <Text style={[styles.weekday, { color: c.textSecondary }]} numberOfLines={1}>
        {day.toLocaleDateString(undefined, { weekday: 'short' }).toLocaleUpperCase()}
      </Text>
      <Text style={[styles.date, { color: c.text }]}>{day.getDate()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { borderRadius: radius.group, borderCurve: 'continuous', overflow: 'hidden' },
  row: { flexDirection: 'row', paddingLeft: spacing.md },
  body: {
    flex: 1,
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingRight: spacing.md,
  },
  compact: { minHeight: 52 },
  day: { width: 34, marginRight: 14, alignItems: 'center', justifyContent: 'center' },
  weekday: { fontSize: 12, fontWeight: '600' },
  date: { fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
