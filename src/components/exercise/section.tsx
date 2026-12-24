import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { radius, spacing, useColors } from '@/constants/theme';

/** A section's title on the exercise page. */
export function Heading({ title }: { title: string }) {
  const c = useColors();
  return (
    <Text accessibilityRole="header" style={[styles.heading, { color: c.text }]}>
      {title}
    </Text>
  );
}

/** A rounded card on the page's surface colour. */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.surface }, style]}>{children}</View>;
}

/** A small capitalised label over a figure. */
export function Label({ children }: { children: string }) {
  const c = useColors();
  return <Text style={[styles.label, { color: c.textSecondary }]}>{children.toLocaleUpperCase()}</Text>;
}

/** Marks a best set within the last week. */
export function NewBadge() {
  const c = useColors();
  return (
    <View style={[styles.badge, { backgroundColor: c.accentTint }]}>
      <Text style={[styles.badgeText, { color: c.onTint }]}>New</Text>
    </View>
  );
}

/** A figure with its unit smaller and quieter: "90 kg". */
export function Figure({ number, unit, size }: { number: string; unit?: string; size: number }) {
  const c = useColors();
  return (
    <Text style={[styles.figure, { color: c.text, fontSize: size, lineHeight: size * 1.25 }]} numberOfLines={1}>
      {number}
      {unit ? <Text style={[styles.unit, { color: c.textSecondary, fontSize: Math.round(size * 0.6) }]}> {unit}</Text> : null}
    </Text>
  );
}

export const shortDay = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

const styles = StyleSheet.create({
  heading: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  card: { borderRadius: radius.hero / 1.6, borderCurve: 'continuous' },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: 0.5 },
  badge: { height: 20, paddingHorizontal: spacing.sm, borderRadius: 10, justifyContent: 'center' },
  badgeText: { fontSize: 12, fontWeight: '700' },
  figure: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  unit: { fontWeight: '500' },
});
