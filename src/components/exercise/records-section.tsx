import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { spacing, useColors } from '@/constants/theme';
import type { ExerciseKind, Unit } from '@/db/types';
import {
  bestTitles,
  bestUnits,
  type Best,
  type BodyWeightRatio,
  type RepRecord,
} from '@/lib/exercise-stats';
import { useSheetParams } from '@/lib/sheet-route';
import { formatDuration, toDisplayWeight } from '@/lib/units';

import { Card, Figure, Heading, Label, NewBadge, shortDay } from './section';

const weight = (kg: number, unit: Unit) => String(Math.round(toDisplayWeight(kg, unit) * 10) / 10);

/** A best as it reads: a number, its unit, and what follows the unit. */
function bestFigure(best: Best, kind: ExerciseKind, unit: Unit): { number: string; unit?: string; after?: string } {
  switch (bestUnits[best.key]) {
    case 'weight':
      if (best.key === 'volume') return { number: Math.round(toDisplayWeight(best.value, unit)).toLocaleString(), unit };
      return { number: (kind === 'bodyweight_reps' ? '+' : '') + weight(best.value, unit), unit };
    case 'set':
      return { number: weight(best.set?.weight_kg ?? 0, unit), unit, after: ` × ${best.set?.reps ?? 0}` };
    case 'reps':
      return { number: String(best.value), unit: 'reps' };
    case 'seconds':
      return { number: formatDuration(best.value) };
  }
}

/** The bests of all time, two to a row, then strength against body weight. */
export function BestsSection({
  bests,
  ratio,
  kind,
  unit,
}: {
  bests: Best[];
  ratio: BodyWeightRatio | null;
  kind: ExerciseKind;
  unit: Unit;
}) {
  const sheet = useSheetParams();
  const c = useColors();
  if (bests.length === 0) return null;
  const rows = Array.from({ length: Math.ceil(bests.length / 2) }, (_, i) => bests.slice(i * 2, i * 2 + 2));
  return (
    <View style={styles.section}>
      <Heading title="Bests" />
      <View style={styles.grid}>
        {rows.map((row, r) => (
          <View key={r} style={styles.gridRow}>
            {row.map((best) => {
              const figure = bestFigure(best, kind, unit);
              const text = `${bestTitles[best.key]}, ${figure.number} ${figure.unit ?? ''}${figure.after ?? ''}, ${shortDay(best.at)}${best.isNew ? ', New' : ''}`;
              return (
                <Pressable
                  key={best.key}
                  accessibilityRole="button"
                  accessibilityLabel={text}
                  onPress={() => router.push({ pathname: '/history/[id]', params: { id: best.workout_id, ...sheet } })}
                  style={({ pressed }) => [styles.tileWrap, pressed && { opacity: 0.7 }]}>
                  <Card style={styles.tile}>
                    <Label>{bestTitles[best.key]}</Label>
                    <Text style={[styles.tileFigure, { color: c.text }]} numberOfLines={1} adjustsFontSizeToFit>
                      <Figure number={figure.number} unit={figure.unit} size={24} />
                      {figure.after}
                    </Text>
                    <Text style={[styles.date, { color: c.textSecondary }]}>{shortDay(best.at)}</Text>
                    {best.isNew && (
                      <View style={styles.tileBadge}>
                        <NewBadge />
                      </View>
                    )}
                  </Card>
                </Pressable>
              );
            })}
            {row.length === 1 && <View style={styles.tileWrap} />}
          </View>
        ))}
      </View>
      {ratio && <RatioCard ratio={ratio} unit={unit} />}
    </View>
  );
}

function RatioCard({ ratio, unit }: { ratio: BodyWeightRatio; unit: Unit }) {
  const c = useColors();
  const top = Math.max(2, Math.ceil(ratio.ratio * 1.15 * 2) / 2);
  const shown = (r: number) => `${(Math.round(r * 100) / 100).toFixed(2)}×`;
  const first = ratio.first;
  const up = first ? ratio.ratio >= first.ratio : true;
  const month = first && new Date(first.at).toLocaleDateString(undefined, { month: 'long' });
  const accent = c.accent as string;
  return (
    <Card style={styles.ratio}>
      <View style={styles.ratioHead}>
        <Label>Body Weight Ratio</Label>
        <Text style={[styles.date, { color: c.textSecondary }]}>
          {weight(ratio.e1rm, unit)} {unit} ÷ {weight(ratio.bodyWeight, unit)} {unit}
        </Text>
      </View>
      <Text style={[styles.ratioValue, { color: c.text }]}>{shown(ratio.ratio)}</Text>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${shown(ratio.ratio)} body weight${first ? `, from ${shown(first.ratio)} in ${month}` : ''}`}
        style={[styles.bar, { backgroundColor: c.inset }]}>
        <View
          style={[
            styles.barFill,
            {
              width: `${Math.min(100, (ratio.ratio / top) * 100)}%`,
              experimental_backgroundImage: accent.startsWith('#')
                ? `linear-gradient(90deg, ${accent}73, ${accent})`
                : undefined,
              backgroundColor: accent.startsWith('#') ? undefined : accent,
            },
          ]}
        />
        {first && (
          <View
            style={[styles.marker, { left: `${Math.min(100, (first.ratio / top) * 100)}%`, backgroundColor: c.text }]}
          />
        )}
      </View>
      {first && (
        <View style={styles.from}>
          <Icon
            ios={up ? 'arrowtriangle.up.fill' : 'arrowtriangle.down.fill'}
            android={up ? 'arrow_drop_up' : 'arrow_drop_down'}
            size={10}
            color={up ? c.accent : c.textSecondary}
          />
          <Text style={[styles.fromText, { color: c.textSecondary }]}>
            from {shown(first.ratio)} in {month}
          </Text>
        </View>
      )}
    </Card>
  );
}

/** The heaviest weight for each rep count, as bars against the heaviest single. */
export function RepRecordsSection({ records, unit }: { records: RepRecord[]; unit: Unit }) {
  const c = useColors();
  const sheet = useSheetParams();
  if (records.length < 2) return null;
  const heaviest = Math.max(...records.map((r) => r.weight_kg));
  return (
    <View style={styles.section}>
      <Heading title="Rep Records" />
      <Card style={styles.reps}>
        {records.map((r, i) => (
          <Pressable
            key={r.reps}
            accessibilityRole="button"
            accessibilityLabel={`${r.reps} reps, ${weight(r.weight_kg, unit)} ${unit}, ${shortDay(r.at)}${r.isNew ? ', New' : ''}`}
            onPress={() => router.push({ pathname: '/history/[id]', params: { id: r.workout_id, ...sheet } })}
            style={[
              styles.repRow,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator },
            ]}>
            <Text style={[styles.repCount, { color: c.textSecondary }]}>×{r.reps}</Text>
            <View style={[styles.repTrack, { backgroundColor: c.inset }]}>
              <View
                style={[
                  styles.repFill,
                  { width: `${(r.weight_kg / heaviest) * 100}%` },
                  r.isNew ? { backgroundColor: c.accent } : { backgroundColor: c.textSecondary, opacity: 0.45 },
                ]}
              />
            </View>
            <View style={styles.repWeight}>
              <Figure number={weight(r.weight_kg, unit)} unit={unit} size={17} />
            </View>
            <View style={styles.repWhen}>
              {r.isNew ? (
                <NewBadge />
              ) : (
                <Text style={[styles.date, { color: c.textSecondary }]}>
                  {new Date(r.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                </Text>
              )}
            </View>
          </Pressable>
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  grid: { gap: 10 },
  gridRow: { flexDirection: 'row', gap: 10 },
  tileWrap: { flex: 1 },
  tile: { paddingHorizontal: spacing.md, paddingTop: 14, paddingBottom: spacing.md, gap: spacing.xs },
  tileFigure: { fontSize: 24, fontWeight: '600', fontVariant: ['tabular-nums'] },
  tileBadge: { position: 'absolute', right: 12, top: 12 },
  date: { fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  ratio: { paddingHorizontal: spacing.md, paddingTop: 14, paddingBottom: spacing.md, gap: 10 },
  ratioHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.sm },
  ratioValue: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  bar: { height: 8, borderRadius: 4, marginTop: 2 },
  barFill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 4 },
  marker: { position: 'absolute', top: -3, width: 2, height: 14, marginLeft: -1, borderRadius: 1, opacity: 0.75 },
  from: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fromText: { fontSize: 15, fontVariant: ['tabular-nums'] },
  reps: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  repRow: { height: 46, flexDirection: 'row', alignItems: 'center', gap: 10 },
  repCount: { width: 34, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  repTrack: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  repFill: { height: 8, borderRadius: 4 },
  repWeight: { width: 80, alignItems: 'flex-end' },
  repWhen: { width: 50, alignItems: 'flex-end' },
});
