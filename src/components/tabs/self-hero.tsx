import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { ReduceMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { Glides, useFlight, type Look } from '@/components/glide/glide';
import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { usePage } from '@/components/page/page';
import { useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { muscleLabel } from '@/lib/labels';
import { fadeIn } from '@/lib/motion';
import { bodyMuscles, facingOf, roundSets, type BodyMuscle, type MuscleProgress } from '@/lib/muscle-progress';
import { weekDone } from '@/lib/streak';
import type { SelfFit } from '@/lib/tabs/fit';
import { behind } from '@/lib/tabs/near';
import { beside, CLOSEST, figureSize, glowsOf, lastTrained, onGoal } from '@/lib/tabs/self';
import { PROFILE } from '@/lib/tabs/turntable';

import { EDGE, words } from './parts';
import { ARRIVES, Turntable } from './turntable';

type Range = readonly [number, number];
type Week = {
  /** Every muscle's last seven days. */
  progress: MuscleProgress[];
  /** The sets each main one should get in them, by the goal. */
  range: Range;
  /** When that was worked out. */
  now: number;
};
type Totals = {
  workouts: number;
  /** This week's, and how many days are planned. */
  week: number;
  planned: number;
  hours: number;
};
type Props = {
  fit: SelfFit;
  /** As it is with nothing floating over the page: the body's drawn that large, and stands smaller while something does. */
  full: SelfFit;
  week: Week | undefined;
  totals: Totals | undefined;
  /** The tab has been opened, so the body's worth making. */
  opened: boolean;
};

const POOL = { dark: '#1D1618', light: '#FFFFFF' };
/** How long it takes to be there, once it's drawn. */
const DRAWS = 200;

/** Where the body turns from. One that steps back from near faces as it did there, and turns round if that's away from you. */
function turnFrom(look: Look | undefined): number | undefined {
  if (look?.of !== 'body') return ARRIVES;
  return behind.includes(look.lit.near) ? Math.PI : undefined;
}
/** For a size of 1: how high its line is, no closer than the font's own, where digits stand in it, and how tall they are. */
const LINE = 1.2;
const FOOT = process.env.EXPO_OS === 'ios' ? 0.9555 : 0.9415;
const CAP = 0.705;
/** How wide a muscle's sets are, and how tall: its words, which grow with the text size, and the line under them. */
const WIDE = 88;
const SAYS = 52;
const UNDER = 7;

/** Profile's first screen: every workout so far, the body that did the last seven days' on its turntable, and what each main muscle got. */
export function SelfHero({ fit, full, week, totals, opened }: Props) {
  const paper = usePaper();
  const { width, fontScale } = useWindowDimensions();
  const [picked, setPicked] = useState<BodyMuscle | null>(null);
  const [facing, setFacing] = useState<{ radians: number } | null>(null);
  const glows = useMemo(() => glowsOf(week?.progress ?? [], picked), [week?.progress, picked]);
  const { k, stands } = fit;
  const pool = POOL[paper.dark ? 'dark' : 'light'];
  const sides = EDGE + fit.side;
  // Two muscles over each other stay apart, however large the text.
  const most = Math.max(1, Math.min(MAX_TEXT_SCALE, (CLOSEST * k - UNDER - 8) / SAYS));
  const wide = WIDE * Math.min(most, Math.max(1, fontScale));
  const shown = week?.progress.find((p) => p.muscle === picked);
  const drawn = useSharedValue(0);
  const { scroll } = usePage();
  const flight = useFlight();
  const [from] = useState(() => turnFrom(flight?.pieces.find(({ as }) => as === 'body')?.from.look));

  const pick = (muscle: BodyMuscle | null) => {
    if (muscle !== picked) Haptics.selectionAsync();
    setPicked(muscle);
  };
  const choose = (muscle: BodyMuscle | null) => {
    pick(muscle === picked ? null : muscle);
    if (muscle && muscle !== picked) setFacing({ radians: facingOf(muscle) });
  };

  return (
    <View style={{ height: fit.height }}>
      <View
        pointerEvents="none"
        style={[styles.pool, { height: fit.height + 90, experimental_backgroundImage: `radial-gradient(64% 40% at 50% 40%, ${pool}, ${pool}00)` }]}
      />

      {totals && <Count workouts={totals.workouts} hours={Math.round(totals.hours)} fit={fit} />}

      {/* Today's body steps back to here, and is there till this one is. */}
      <Glides as="body" look={{ of: 'stand', view: PROFILE, drawn, scroll }} style={[styles.stand, stands]}>
        <View />
      </Glides>

      {opened && (
        <Turntable
          // What it's drawn on can't be made another size.
          key={`${full.stands.width} ${full.stands.height}`}
          glows={glows}
          facing={facing}
          onPick={(id) => choose(bodyMuscles[id - 1] ?? null)}
          onTurn={() => pick(null)}
          arriveFrom={from}
          onReady={() => drawn.set(withTiming(1, { duration: DRAWS, reduceMotion: ReduceMotion.Never }))}
          style={{
            position: 'absolute',
            left: stands.left,
            top: stands.top,
            width: full.stands.width,
            height: full.stands.height,
            transformOrigin: 'left top',
            transform: [{ scale: k / full.k }],
          }}
        />
      )}

      {week && (
        <Text
          // Clear of the shoulder beside it.
          maxFontSizeMultiplier={Math.min(most, 1.15)}
          pointerEvents="none"
          style={[words.small, styles.said, { top: fit.said, left: sides, color: paper.dim }]}>
          Sets in 7 days
        </Text>
      )}
      {week &&
        beside.map(({ muscle, side, at }) => {
          const its = week.progress.find((p) => p.muscle === muscle);
          return (
            its && (
              <Muscle
                key={muscle}
                its={its}
                range={week.range}
                most={most}
                picked={muscle === picked}
                away={picked !== null && muscle !== picked}
                onPress={() => choose(muscle)}
                style={{ top: fit.top + at * k, [side]: sides, width: wide }}
                right={side === 'right'}
              />
            )
          );
        })}

      {totals && week && (
        <Animated.View
          key={shown?.muscle ?? 'week'}
          entering={fadeIn(200)}
          pointerEvents="none"
          style={[styles.feet, { top: fit.feet, left: sides, right: sides }]}>
          {shown ? (
            <>
              <Foot
                figure={roundSets(shown.sets)}
                {...ofGoal(shown, week.range)}
                under={muscleLabel[shown.muscle]}
                least={(width - 2 * sides - GAP) / 2}
              />
              <Foot said={shown.rested ? 'Rested' : 'Recovering'} under={lastTrained(shown.hoursRested, week.now)} />
            </>
          ) : (
            <>
              <Foot
                {...parted(weekDone(totals.week, totals.planned))}
                under="this week"
                least={(width - 2 * sides - GAP) / 2}
              />
              <Foot figure={String(onGoal(week.progress, week.range[0]))} said={`of ${beside.length} muscles`} under="on goal" />
            </>
          )}
        </Animated.View>
      )}
    </View>
  );
}

/** "3 of 4" and "workouts", as a figure and what's said beside it. */
function parted({ count, unit }: ReturnType<typeof weekDone>) {
  const [figure, ...rest] = count.split(' ');
  return { figure, said: [...rest, unit].join(' ') };
}

/** What a muscle's sets are out of, and whether it's got there. The goal's range is for the main ones: another only says how many. */
function ofGoal({ muscle, sets }: MuscleProgress, [low, high]: Range) {
  if (!beside.some((b) => b.muscle === muscle)) return { said: roundSets(sets) === '1' ? 'set' : 'sets', met: false };
  return { said: `of ${low}–${high} sets`, met: sets >= low };
}

/** Every workout so far, behind the head of who did them. */
function Count({ workouts, hours, fit }: { workouts: number; hours: number; fit: SelfFit }) {
  const paper = usePaper();
  const { width, fontScale } = useWindowDimensions();
  const figures = workouts.toLocaleString();
  const lines = [workouts === 1 ? 'workout' : 'workouts'];
  if (hours > 0) lines.push(`${hours.toLocaleString()} ${hours === 1 ? 'hour' : 'hours'}`);
  const said = fit.low ? [lines.join(' · ')] : lines;
  const left = fit.side + EDGE;
  const label = 10 + 8.7 * Math.max(...said.map((line) => line.length)) * Math.min(MAX_TEXT_SCALE, Math.max(1, fontScale));
  const size = figureSize(figures, width - left - fit.side - EDGE - label, fit.digits / CAP);
  return (
    <Animated.View
      entering={fadeIn(200)}
      accessible
      accessibilityLabel={[figures, ...lines].join(' ')}
      pointerEvents="none"
      style={[styles.count, { left, top: fit.count - FOOT * size }]}>
      <Text allowFontScaling={false} style={{ color: paper.ink, fontSize: size, lineHeight: LINE * size, fontWeight: '700', letterSpacing: -0.045 * size }}>
        {figures}
      </Text>
      <Text
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={[words.text, styles.label, { color: paper.dim, marginTop: (FOOT - CAP) * size - 3 }]}>
        {said.join('\n')}
      </Text>
    </Animated.View>
  );
}

type MuscleProps = {
  its: MuscleProgress;
  range: Range;
  /** The most its words grow with the text size. */
  most: number;
  picked: boolean;
  /** Another one's picked. */
  away: boolean;
  onPress: () => void;
  style: object;
  right: boolean;
};

/** A muscle's sets of what the goal asks for, over a line that fills on the way there. */
function Muscle({ its, range, most, picked, away, onPress, style, right }: MuscleProps) {
  const c = useColors();
  const paper = usePaper();
  const [low, high] = range;
  const met = its.sets >= low;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: picked }}
      accessibilityLabel={`${muscleLabel[its.muscle]}, ${roundSets(its.sets)} of ${low} to ${high} sets`}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.muscle, style, pressed && styles.pressed]}>
      <Animated.View style={{ opacity: away ? 0.3 : 1, transitionProperty: 'opacity', transitionDuration: 250 }}>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
          maxFontSizeMultiplier={most}
          style={[words.small, right && styles.toRight, { color: paper.dim }]}>
          {muscleLabel[its.muscle]}
        </Text>
        <View style={[styles.got, right && styles.atRight]}>
          <Text numberOfLines={1} maxFontSizeMultiplier={most} style={[words.small, { color: paper.dim }]}>
            <Text style={[styles.sets, { color: paper.ink }]}>{roundSets(its.sets)}</Text>
            {!met && ` of ${low}`}
          </Text>
          {met && <Icon ios="checkmark" android="check" size={16} weight="bold" color={c.accent} />}
        </View>
        <View style={[styles.meter, { backgroundColor: paper.off }]}>
          {its.sets > 0 && (
            <View
              style={[
                styles.done,
                { width: `${Math.min(1, its.sets / low) * 100}%`, backgroundColor: met ? c.accent : paper.faint },
                met && paper.dark && { boxShadow: `0 0 9px ${c.accent}8C` },
              ]}
            />
          )}
        </View>
      </Animated.View>
    </Pressable>
  );
}

type FootProps = {
  figure?: string;
  /** It's what the goal asks for. */
  met?: boolean;
  said: string;
  /** Said more quietly under that. */
  under: string;
  /** The least room it takes, so what's beside it stands in the middle. */
  least?: number;
};

/** A figure at the body's feet, and what it is. */
function Foot({ figure, met = false, said, under, least }: FootProps) {
  const c = useColors();
  const paper = usePaper();
  return (
    <View accessible accessibilityLabel={[figure, said, under].filter(Boolean).join(' ')} style={[styles.foot, least === undefined ? styles.rest : { minWidth: least }]}>
      {figure !== undefined && (
        <Text maxFontSizeMultiplier={1.15} style={[styles.value, { color: met ? c.accent : paper.ink }]}>
          {figure}
        </Text>
      )}
      <View style={styles.rest}>
        {[said, under].map((line, i) => (
          <Text
            key={i}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            maxFontSizeMultiplier={1.15}
            style={[i === 0 ? words.text : words.small, i === 0 && styles.first, { color: i === 0 ? paper.ink : paper.dim }]}>
            {line}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Between the two at its feet. */
const GAP = 14;

const styles = StyleSheet.create({
  pool: { position: 'absolute', left: 0, right: 0, top: 0 },
  stand: { position: 'absolute' },
  count: { position: 'absolute', flexDirection: 'row' },
  label: { marginLeft: 10 },
  said: { position: 'absolute' },
  muscle: { position: 'absolute' },
  pressed: { opacity: 0.55 },
  toRight: { textAlign: 'right' },
  got: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  atRight: { justifyContent: 'flex-end' },
  sets: { fontSize: 28, lineHeight: 32, fontWeight: '700', letterSpacing: -0.84 },
  meter: { height: 3, marginTop: 4, borderRadius: 1.5 },
  done: { height: 3, borderRadius: 1.5 },
  feet: { position: 'absolute', flexDirection: 'row', gap: GAP },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rest: { flexShrink: 1 },
  value: { fontSize: 46, lineHeight: 48, fontWeight: '700', letterSpacing: -1.6, fontVariant: ['tabular-nums'] },
  first: { lineHeight: 22 },
});
