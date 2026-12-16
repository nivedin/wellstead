import { router } from 'expo-router';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { Sparkline } from '@/components/sparkline';
import { hex, radius, spacing, useColors } from '@/constants/theme';
import type { BodyWeight, Unit } from '@/db/types';
import { recentDay } from '@/lib/days';
import { formatWeight } from '@/lib/units';
import { changeWindow, formatWeightChange, weightChange } from '@/lib/weight-change';

/** Days the change is over, as on the weight page. */
const DAYS = 30;

/** The latest weigh-in and its change, drawn as a line. Opens the weight page. */
export function WeightCard({ entries, unit, today }: { entries: BodyWeight[]; unit: Unit; today: number }) {
  const c = useColors();
  const line = hex[useColorScheme() === 'dark' ? 'dark' : 'light'].textSecondary;
  const [latest] = entries;
  const change = weightChange(entries, DAYS);
  const window = changeWindow(entries, DAYS);
  const detail =
    latest && (change != null ? `${formatWeightChange(change, unit)} in ${DAYS} days` : recentDay(latest.logged_at, today));

  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={latest ? `Body Weight, ${formatWeight(latest.kg, unit)} ${unit}, ${detail}` : 'Body Weight'}
      onPress={() => router.push('/profile/weight')}
      style={[styles.card, { backgroundColor: c.surface }]}>
      <View style={styles.title}>
        <Text style={[styles.name, { color: c.text }]}>Body Weight</Text>
        <Icon ios="chevron.right" android="chevron_right" size={14} color={c.textSecondary} />
      </View>
      {latest && (
        <View style={styles.body}>
          <View style={styles.figures}>
            <Text style={[styles.value, { color: c.text }]} numberOfLines={1}>
              {formatWeight(latest.kg, unit)} {unit}
            </Text>
            <Text style={[styles.detail, { color: c.textSecondary }]} numberOfLines={1}>
              {detail}
            </Text>
          </View>
          {window.length > 1 && (
            <View style={styles.line}>
              <Sparkline
                points={window.map((e) => ({ at: e.logged_at, value: e.kg }))}
                start={window[0].logged_at}
                end={latest.logged_at}
                color={line}
                height={44}
              />
            </View>
          )}
        </View>
      )}
    </PressScale>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.md, gap: spacing.xs, borderRadius: radius.group, borderCurve: 'continuous' },
  title: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  name: { fontSize: 15, fontWeight: '600' },
  body: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: spacing.md },
  figures: { flexShrink: 1 },
  value: { fontSize: 28, fontWeight: '700', fontVariant: ['tabular-nums'] },
  detail: { fontSize: 15, fontVariant: ['tabular-nums'] },
  line: { width: 120 },
});
