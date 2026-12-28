import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { Big, Fact, Quiet } from '@/components/page/parts';
import { HEADING_SCALE, Meter, PR, Section, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import type { ExerciseKind, Unit } from '@/db/types';
import { useDb } from '@/db/use-db';
import { otherYear } from '@/lib/days';
import { bestTitles, bestUnits, type Best, type BodyWeightRatio, type RepRecord } from '@/lib/exercise-stats';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { ofClient } from '@/lib/of-client';
import { repsWord } from '@/lib/set-format';
import { useSheetParams } from '@/lib/sheet-route';
import { formatDuration, toDisplayWeight } from '@/lib/units';

import { shortDay } from './history';

const weight = (kg: number, unit: Unit) => String(Math.round(toDisplayWeight(kg, unit) * 10) / 10);
const dayOf = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: otherYear(ms) ? 'numeric' : undefined,
  });

/** A best as it reads: a number, its unit, and what follows that. */
function readBest(best: Best, kind: ExerciseKind, unit: Unit): { number: string; unit?: string; after?: string } {
  switch (bestUnits[best.key]) {
    case 'weight':
      if (best.key === 'volume')
        return { number: Math.round(toDisplayWeight(best.value, unit)).toLocaleString(), unit };
      return { number: (kind === 'bodyweight_reps' ? '+' : '') + weight(best.value, unit), unit };
    case 'set':
      return { number: weight(best.set?.weight_kg ?? 0, unit), unit: `${unit} ×`, after: String(best.set?.reps ?? 0) };
    case 'reps':
      return { number: String(best.value), unit: repsWord(best.value) };
    case 'seconds':
      return { number: formatDuration(best.value) };
  }
}

/** The bests of all time, two to a row. Each opens the workout it was in. */
export function Bests({ bests, kind, unit }: { bests: Best[]; kind: ExerciseKind; unit: Unit }) {
  const db = useDb();
  const paper = usePaper();
  const sheet = useSheetParams();
  if (bests.length === 0) return null;
  return (
    <Section wide title="Bests">
      <View style={styles.grid}>
        {bests.map((best) => {
          const { number, unit: its, after } = readBest(best, kind, unit);
          return (
            <Pressable
              key={best.key}
              accessibilityRole="button"
              accessibilityLabel={[
                bestTitles[best.key],
                [number, its, after].filter(Boolean).join(' '),
                shortDay(best.at),
                best.isNew && 'New',
              ]
                .filter(Boolean)
                .join(', ')}
              onPress={() => router.push({ pathname: '/history/[id]', params: { id: best.workout_id, ...sheet, ...ofClient(db) } })}
              style={({ pressed }) => [styles.best, pressed && styles.pressed]}>
              <Fact>
                {number}
                {its && <Quiet>{` ${its}${after ? ' ' : ''}`}</Quiet>}
                {after}
              </Fact>
              <Text
                maxFontSizeMultiplier={HEADING_SCALE}
                numberOfLines={1}
                style={[words.text, styles.what, { color: paper.ink }]}>
                {bestTitles[best.key]}
              </Text>
              <View style={styles.when}>
                <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.small, { color: paper.dim }]}>
                  {dayOf(best.at)}
                </Text>
                {best.isNew && <PR>New</PR>}
              </View>
            </Pressable>
          );
        })}
      </View>
    </Section>
  );
}

/** The best single there'd be against what you weigh, and where that was the first month. */
export function Ratio({ ratio, unit, width }: { ratio: BodyWeightRatio; unit: Unit; width: number }) {
  const c = useColors();
  const paper = usePaper();
  const top = Math.max(2, Math.ceil(ratio.ratio * 1.15 * 2) / 2);
  const shown = (r: number) => `${(Math.round(r * 100) / 100).toFixed(2)}×`;
  const { first } = ratio;
  const month =
    first &&
    new Date(first.at).toLocaleDateString(undefined, {
      month: 'long',
      year: otherYear(first.at) ? 'numeric' : undefined,
    });
  const sum = `${weight(ratio.e1rm, unit)} ÷ ${weight(ratio.bodyWeight, unit)} ${unit}`;
  const label = `${shown(ratio.ratio)} body weight, ${sum}${first ? `, ${shown(first.ratio)} in ${month}` : ''}`;
  return (
    <Section wide title="Body Weight Ratio">
      <Big figure={shown(ratio.ratio)} width={width} label={label}>
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.small, { color: paper.dim }]}>
          {sum}
        </Text>
      </Big>
      <View style={[styles.mark, { backgroundColor: paper.off }]}>
        <View
          style={[
            styles.lit,
            {
              width: `${Math.min(100, (ratio.ratio / top) * 100)}%`,
              experimental_backgroundImage: `linear-gradient(90deg, ${c.accent}55, ${c.accentPale})`,
              boxShadow: paper.dark ? `0 0 12px ${c.accent}73` : undefined,
            },
          ]}
        />
        {first && (
          <View
            style={[styles.was, { left: `${Math.min(100, (first.ratio / top) * 100)}%`, backgroundColor: paper.ink }]}
          />
        )}
      </View>
      {first && (
        <Text
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          maxFontSizeMultiplier={HEADING_SCALE}
          style={[words.small, { color: paper.dim }]}>
          {shown(first.ratio)} in {month}
        </Text>
      )}
    </Section>
  );
}

/** The heaviest weight for each count of reps, against the heaviest of all. Each opens the workout it was in. */
export function RepRecords({ records, unit }: { records: RepRecord[]; unit: Unit }) {
  const db = useDb();
  const paper = usePaper();
  const sheet = useSheetParams();
  if (records.length < 2) return null;
  const heaviest = Math.max(...records.map((r) => r.weight_kg));
  return (
    <Section wide title="Rep Records">
      <View style={styles.reps}>
        {records.map((r) => (
          <Pressable
            key={r.reps}
            accessibilityRole="button"
            accessibilityLabel={`${r.reps} ${r.reps === 1 ? 'rep' : 'reps'}, ${weight(r.weight_kg, unit)} ${unit}, ${shortDay(r.at)}${r.isNew ? ', New' : ''}`}
            onPress={() => router.push({ pathname: '/history/[id]', params: { id: r.workout_id, ...sheet, ...ofClient(db) } })}
            style={({ pressed }) => [styles.rep, pressed && styles.pressed]}>
            <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.text, styles.count, { color: paper.dim }]}>
              ×{r.reps}
            </Text>
            <View style={styles.along}>
              <Meter share={r.weight_kg / heaviest} quiet={!r.isNew} />
            </View>
            <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.weighs, { color: paper.ink }]}>
              {weight(r.weight_kg, unit)}
              <Quiet small>{` ${unit}`}</Quiet>
            </Text>
          </Pressable>
        ))}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 30, columnGap: 20 },
  best: { flexGrow: 1, flexBasis: '40%', maxWidth: '50%' },
  pressed: { opacity: 0.55 },
  what: { lineHeight: 22 },
  when: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  mark: { height: 4, marginTop: 14, marginBottom: 10, borderRadius: 2 },
  lit: { height: 4, borderRadius: 2 },
  was: { position: 'absolute', top: -4, width: 2, height: 12, marginLeft: -1, borderRadius: 1 },
  reps: { marginTop: -8 },
  rep: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  count: { width: 38 },
  along: { flex: 1 },
  weighs: {
    minWidth: 72,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.6,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
});
