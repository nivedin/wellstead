import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { muscleLabel } from '@/lib/labels';
import { fadeIn } from '@/lib/motion';
import { bodyMuscles, facingOf, roundSets, type BodyMuscle, type MuscleProgress } from '@/lib/muscle-progress';
import type { SelfFit } from '@/lib/tabs/fit';
import { beside, CLOSEST, figureSize, glowsOf, inRange, lastTrained, reachOf } from '@/lib/tabs/self';

import { EDGE, words } from './parts';
import { Turntable } from './turntable';

type Range = readonly [number, number];
type Week = {
  /** Every muscle's last seven days. */
  progress: MuscleProgress[];
  /** The sets each should get in them, by the goal. */
  range: Range;
  /** When that was worked out. */
  now: number;
};
type Totals = {
  workouts: number;
  /** Days trained this week, and how many are planned. */
  trained: number;
  planned: number;
  hours: number;
};
type Props = {
  fit: SelfFit;
  week: Week | undefined;
  totals: Totals | undefined;
  /** The tab has been opened, so the body's worth making. */
  opened: boolean;
};

const POOL = { dark: '#1D1618', light: '#FFFFFF' };
/** How large the count is on the screen it was drawn for. */
const COUNT = 150;
/** For a size of 1: how high its line is, no closer than the font's own, where digits stand in it, and how tall they are. */
const LINE = 1.2;
const FOOT = process.env.EXPO_OS === 'ios' ? 0.9555 : 0.9415;
const CAP = 0.705;
/** How wide a muscle's sets are, and how tall. */
const WIDE = 88;
const TALL = 60;

/** Profile's first screen: every workout so far, the body that did the last seven days' on its turntable, and what each main muscle got. */
export function SelfHero({ fit, week, totals, opened }: Props) {
  const paper = usePaper();
  const [picked, setPicked] = useState<BodyMuscle | null>(null);
  const [facing, setFacing] = useState<{ radians: number } | null>(null);
  const glows = useMemo(() => glowsOf(week?.progress ?? [], picked), [week?.progress, picked]);
  const { k, stands } = fit;
  const pool = POOL[paper.dark ? 'dark' : 'light'];
  // Two muscles beside each other stay apart, however large the text.
  const scale = Math.min(MAX_TEXT_SCALE, (CLOSEST * k - 8) / (TALL - 8));
  const shown = week?.progress.find((p) => p.muscle === picked);

  const pick = (muscle: BodyMuscle | null) => {
    if (muscle !== picked) Haptics.selectionAsync();
    setPicked(muscle);
  };
  const choose = (muscle: BodyMuscle) => {
    pick(muscle === picked ? null : muscle);
    if (muscle !== picked) setFacing({ radians: facingOf(muscle) });
  };

  const said = (key: string, side: 'left' | 'right', strong: string | null, quiet: string) => (
    <Animated.View
      key={key}
      entering={fadeIn(180)}
      pointerEvents="none"
      style={[styles.said, { top: fit.said, [side]: EDGE + fit.side }, side === 'right' && styles.right]}>
      {strong !== null && (
        <Text maxFontSizeMultiplier={scale} style={[words.small, styles.bold, { color: paper.ink }]}>
          {strong}
        </Text>
      )}
      <Text maxFontSizeMultiplier={scale} style={[words.small, { color: paper.dim }]}>
        {quiet}
      </Text>
    </Animated.View>
  );

  return (
    <View style={{ height: fit.height }}>
      <View
        pointerEvents="none"
        style={[styles.pool, { height: fit.height + 90, experimental_backgroundImage: `radial-gradient(64% 40% at 50% 40%, ${pool}, ${pool}00)` }]}
      />

      {totals && <Count workouts={totals.workouts} fit={fit} />}

      {opened && (
        <Turntable
          glows={glows}
          facing={facing}
          onPick={(id) => pick(bodyMuscles[id - 1] ?? null)}
          onTurn={() => pick(null)}
          style={{ position: 'absolute', ...stands }}
        />
      )}

      {/* A muscle that isn't beside the body says its own name. */}
      {shown && !beside.some((b) => b.muscle === shown.muscle)
        ? said(shown.muscle, 'left', muscleLabel[shown.muscle], `${roundSets(shown.sets)} ${roundSets(shown.sets) === '1' ? 'set' : 'sets'}`)
        : said('week', 'left', null, 'Last 7 days')}
      {shown && week
        ? said(`${shown.muscle} rest`, 'right', shown.rested ? 'Rested' : 'Recovering', lastTrained(shown.hoursRested, week.now))
        : week && said('range', 'right', null, `${inRange(week.progress, week.range)} of ${beside.length} in range`)}

      {week &&
        beside.map(({ muscle, side, at }) => {
          const its = week.progress.find((p) => p.muscle === muscle);
          return (
            its && (
              <Muscle
                key={muscle}
                its={its}
                range={week.range}
                scale={scale}
                picked={muscle === picked}
                away={picked !== null && muscle !== picked}
                onPress={() => choose(muscle)}
                style={{ top: fit.top + at * k, [side]: EDGE + fit.side }}
                right={side === 'right'}
              />
            )
          );
        })}

      {totals && (
        <Animated.View entering={fadeIn(200)} style={[styles.totals, { top: fit.totals, left: EDGE + fit.side, right: EDGE + fit.side }]}>
          <Total value={String(totals.trained)} of={totals.planned > 0 ? `of ${totals.planned} this week` : 'this week'} />
          <Total value={Math.round(totals.hours).toLocaleString()} of={Math.round(totals.hours) === 1 ? 'hour' : 'hours'} />
        </Animated.View>
      )}
    </View>
  );
}

/** Every workout so far, behind the head of who did them. */
function Count({ workouts, fit }: { workouts: number; fit: SelfFit }) {
  const paper = usePaper();
  const { width, fontScale } = useWindowDimensions();
  const figures = workouts.toLocaleString();
  const left = fit.side + 24 * fit.k;
  const label = 74 * Math.min(MAX_TEXT_SCALE, Math.max(1, fontScale));
  const size = figureSize(figures, width - left - fit.side - EDGE - label, COUNT * fit.k);
  return (
    <Animated.View
      entering={fadeIn(200)}
      accessible
      accessibilityLabel={`${figures} ${workouts === 1 ? 'workout' : 'workouts'}`}
      pointerEvents="none"
      style={[styles.count, { left, top: fit.count - FOOT * size }]}>
      <Text allowFontScaling={false} style={{ color: paper.ink, fontSize: size, lineHeight: LINE * size, fontWeight: '700', letterSpacing: -0.045 * size }}>
        {figures}
      </Text>
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.label, { color: paper.dim, marginTop: (FOOT - CAP) * size - 2 }]}>
        {workouts === 1 ? 'workout' : 'workouts'}
      </Text>
    </Animated.View>
  );
}

type MuscleProps = {
  its: MuscleProgress;
  range: Range;
  scale: number;
  picked: boolean;
  /** Another one's picked. */
  away: boolean;
  onPress: () => void;
  style: object;
  right: boolean;
};

/** A muscle's sets, over a line with the goal's range marked on it. */
function Muscle({ its, range, scale, picked, away, onPress, style, right }: MuscleProps) {
  const c = useColors();
  const paper = usePaper();
  const [low, high] = range;
  const share = (sets: number) => `${Math.min(1, sets / reachOf(range)) * 100}%` as const;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: picked }}
      accessibilityLabel={`${muscleLabel[its.muscle]}, ${roundSets(its.sets)} sets of ${low} to ${high}`}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.muscle, style, pressed && styles.pressed]}>
      <Animated.View style={{ opacity: away ? 0.26 : 1, transitionProperty: 'opacity', transitionDuration: 250 }}>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
          maxFontSizeMultiplier={scale}
          style={[words.small, right && styles.toRight, { color: paper.dim }]}>
          {muscleLabel[its.muscle]}
        </Text>
        <Text numberOfLines={1} maxFontSizeMultiplier={scale} style={[styles.sets, right && styles.toRight, { color: paper.ink }]}>
          {roundSets(its.sets)}
        </Text>
        <View style={[styles.meter, { backgroundColor: paper.off }]}>
          <View style={[styles.part, { left: share(low), width: share(high - low), backgroundColor: paper.faint }]} />
          {its.sets > 0 && (
            <View
              style={[
                styles.part,
                styles.done,
                { width: share(its.sets), backgroundColor: c.accent, boxShadow: paper.dark ? `0 0 9px ${c.accent}8C` : undefined },
              ]}
            />
          )}
        </View>
      </Animated.View>
    </Pressable>
  );
}

function Total({ value, of }: { value: string; of: string }) {
  const paper = usePaper();
  return (
    <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={[words.text, styles.total, { color: paper.dim }]}>
      <Text style={[styles.value, { color: paper.ink }]}>{value}</Text> {of}
    </Text>
  );
}

const styles = StyleSheet.create({
  pool: { position: 'absolute', left: 0, right: 0, top: 0 },
  count: { position: 'absolute', flexDirection: 'row' },
  label: { marginLeft: 5, fontSize: 17, lineHeight: 22, fontWeight: '500', letterSpacing: -0.2 },
  said: { position: 'absolute' },
  right: { alignItems: 'flex-end' },
  bold: { fontWeight: '700' },
  muscle: { position: 'absolute', width: WIDE },
  pressed: { opacity: 0.55 },
  toRight: { textAlign: 'right' },
  sets: { fontSize: 28, lineHeight: 32, fontWeight: '700', letterSpacing: -0.84 },
  meter: { height: 3, marginTop: 5, borderRadius: 1.5 },
  part: { position: 'absolute', top: 0, height: 3 },
  done: { left: 0, borderRadius: 1.5 },
  totals: { position: 'absolute', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  total: { flexShrink: 1 },
  value: { fontSize: 46, lineHeight: 48, fontWeight: '700', letterSpacing: -1.6 },
});
