import { Canvas, Circle } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { alpha, HeartGlyph, HeartLine } from '@/components/heart-line';
import { usePaper } from '@/components/one/paper';
import { HEADING_SCALE, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import type { WorkoutFacts } from '@/db/workout-review';
import { CARD_GAP, clipHeart, heartScale, heartSummary, type HeartSample } from '@/lib/heart';
import { withoutEquipment } from '@/lib/labels';
import { formatDuration } from '@/lib/units';
import { liftChange, setAmount } from '@/lib/workout-review';
import { usualRest } from '@/lib/workout-review-protocol';

const HEART = 84;
const SETS = 120;
const GAP = 28;
const BAR = 10;

type Props = {
  facts: WorkoutFacts;
  startedAt: number;
  endedAt: number;
  /** Its heart rate, when there's any: this phone's own, whatever Claude was told. */
  heart: HeartSample[] | null;
  on: number;
  onChoose: (exercise: number) => void;
  width: number;
};

/** Every set as a bar where it fell in the workout, under its pulse, and every exercise's sets: tapping one lights its own. */
export function Detail({ facts: { request, exercises }, startedAt, endedAt, heart, on, onChoose, width }: Props) {
  const paper = usePaper();
  const c = useColors();
  const chosen = request.exercises[on];
  const { checked } = exercises[on];
  const rest = usualRest(chosen.sets.map((s) => s.rest));

  // Between the first set and the last, with a little room: what came before and after is nothing's.
  const all = exercises.flatMap((e) => e.checked);
  const room = Math.max(60_000, (Math.max(...all) - Math.min(...all)) * 0.03);
  const from = Math.max(startedAt, Math.min(...all) - room);
  const to = Math.min(Math.max(endedAt, from + 60_000), Math.max(...all) + room);
  const x = (at: number) => ((at - from) / (to - from)) * (width - BAR) + BAR / 2;

  const beats = heart && clipHeart(heart, from, to);
  const scale = beats && beats.length > 1 ? heartScale(beats, 30) : null;
  const mine = heart && heartSummary(clipHeart(heart, checked[0] - 60_000, checked[checked.length - 1]));
  const middle = beats?.find(([at]) => at >= checked[Math.floor(checked.length / 2)]);

  const work = request.exercises.map((e) => e.sets.map((s) => s.reps ?? (s.seconds ?? 0) / 5));
  const most = Math.max(1, ...work.flat());

  return (
    <View>
      <View style={styles.head}>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          maxFontSizeMultiplier={HEADING_SCALE}
          style={[styles.title, { color: paper.ink }]}>
          {withoutEquipment(chosen.name)}
        </Text>
        <View style={styles.facts}>
          {rest !== null && <Text style={[words.text, { color: paper.dim }]}>{formatDuration(rest)} rests</Text>}
          {mine && (
            <View style={styles.pulse} accessible accessibilityLabel={`${mine.average} beats per minute`}>
              <HeartGlyph size={15} colors={[c.heartHot, c.heart, c.heartDeep]} color={c.heart} />
              <Text style={[words.text, words.strong, { color: c.heartText }]}>{mine.average}</Text>
            </View>
          )}
        </View>
      </View>

      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {beats && scale && (
          <Canvas style={{ width, height: HEART, marginBottom: GAP }}>
            <HeartLine
              samples={beats}
              from={from}
              to={to}
              {...scale}
              left={BAR / 2}
              top={4}
              width={width - BAR}
              height={HEART - 8}
              gap={CARD_GAP}
              color={c.heart}
              lineWidth={2}
            />
            {middle && (
              <>
                <Circle cx={x(middle[0])} cy={pulseY(middle[1], scale)} r={9} color={alpha(c.heart, 0.25)} />
                <Circle cx={x(middle[0])} cy={pulseY(middle[1], scale)} r={4.5} color={c.heart} />
              </>
            )}
          </Canvas>
        )}
        <View style={{ height: SETS }}>
          {exercises.flatMap((e, i) =>
            e.checked.map((at, j) => (
              <View
                key={`${i}-${j}`}
                style={[
                  styles.bar,
                  {
                    left: x(at) - BAR / 2,
                    height: Math.max(8, (work[i][j] / most) * SETS),
                    backgroundColor: i === on ? c.accent : paper.off,
                    zIndex: i === on ? 1 : 0,
                  },
                ]}
              />
            )),
          )}
        </View>
      </View>

      <View style={styles.list}>
        {request.exercises.map((e, i) => {
          const { text, better } = liftChange(e);
          return (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityState={{ selected: i === on }}
              onPress={() => {
                if (i === on) return;
                Haptics.selectionAsync();
                onChoose(i);
              }}
              style={({ pressed }) => [
                styles.row,
                i === on && { backgroundColor: paper.quiet },
                { opacity: pressed && i !== on ? 0.6 : 1 },
              ]}>
              <Text numberOfLines={1} style={[words.text, words.strong, styles.name, { color: paper.ink }]}>
                {withoutEquipment(e.name)}
              </Text>
              <Text numberOfLines={1} style={[words.text, styles.sets, { color: paper.dim }]}>
                {e.sets.map(setAmount).join(', ')}
              </Text>
              <Text style={[words.text, words.strong, styles.change, { color: better ? c.accent : paper.dim }]}>
                {text}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const pulseY = (bpm: number, { lo, hi }: { lo: number; hi: number }) => 4 + (HEART - 8) * (1 - (bpm - lo) / (hi - lo));

const styles = StyleSheet.create({
  head: { marginBottom: 24 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.7 },
  /** As tall with nothing in it, so the bars stay where they are from one exercise to the next. */
  facts: { minHeight: 24, flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 2 },
  pulse: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bar: { position: 'absolute', bottom: 0, width: BAR, borderRadius: 3 },
  list: { marginTop: 12, marginHorizontal: -14 },
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 14,
    borderRadius: 30,
    borderCurve: 'continuous',
  },
  name: { flex: 1 },
  sets: { flexShrink: 1, textAlign: 'right' },
  change: { minWidth: 62, textAlign: 'right' },
});
