import { StyleSheet, Text, View, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { spacing, useColors } from '@/constants/theme';

/** The gold of the first-place medal on the exercise screen. */
export const GOLD = '#D9A53A';

const rise = FadeInDown.duration(200).withInitialValues({ transform: [{ translateY: 6 }] });

/**
 * A small label over a number, such as Time over "1h 5min". `trophy` puts a gold trophy before it.
 * With `rises`, a new value comes up into place.
 */
export function Stat({
  label,
  value,
  trophy,
  color,
  rises,
  style,
}: {
  label: string;
  value: string;
  trophy?: boolean;
  color?: ColorValue;
  rises?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  return (
    <View style={[styles.stat, style]}>
      <Text style={[styles.label, { color: c.textSecondary }]}>{label}</Text>
      <View style={styles.valueRow}>
        {trophy && <Icon ios="trophy.fill" android="emoji_events" size={18} color={GOLD} />}
        <Animated.Text
          key={rises ? value : undefined}
          entering={rises ? rise : undefined}
          style={[styles.value, { color: color ?? c.text }]}>
          {value}
        </Animated.Text>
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
