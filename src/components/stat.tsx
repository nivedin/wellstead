import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { spacing, useColors } from '@/constants/theme';

/** The gold of the first-place medal on the exercise screen. */
export const GOLD = '#D9A53A';

/** A small label over a number, such as Time over "1h 5min". `trophy` puts a gold trophy before it. */
export function Stat({
  label,
  value,
  trophy,
  style,
}: {
  label: string;
  value: string;
  trophy?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  return (
    <View style={[styles.stat, style]}>
      <Text style={[styles.label, { color: c.textSecondary }]}>{label}</Text>
      <View style={styles.valueRow}>
        {trophy && <Icon ios="trophy.fill" android="emoji_events" size={18} color={GOLD} />}
        <Text style={[styles.value, { color: c.text }]}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stat: { gap: 2 },
  label: { fontSize: 13 },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  value: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
