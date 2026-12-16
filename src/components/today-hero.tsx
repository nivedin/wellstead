import { router } from 'expo-router';
import { useMemo, useRef, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { type SharedValue } from 'react-native-reanimated';

import { BodyFigure } from '@/components/body/body-figure';
import { useGradientBodyLook } from '@/components/body/body-look';
import type { BodyLook } from '@/components/body/body-scene';
import { GrainyGradient } from '@/components/grainy-gradient';
import { Icon } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { radius, spacing, useColors } from '@/constants/theme';
import type { Muscle } from '@/db/types';
import { withoutEquipment } from '@/lib/labels';
import { fadeIn } from '@/lib/motion';
import { exerciseMuscles } from '@/lib/muscle-progress';
import type { Step, TodayState } from '@/lib/today';
import { formatDuration } from '@/lib/units';
import { useNow } from '@/lib/use-now';
import type { Hero, HeroExercise } from '@/lib/use-today';

const PAD_X = 22;
const PAD_TOP = 24;
const PAD_BOTTOM = 22;
const FIGURE_WIDTH = 138;
const FIGURE_HEIGHT = 276;
const TILE = 52;
const TILE_GAP = 13;
/** Room above the tiles for a done tile's tick, which sits over its corner. */
const TICK_ROOM = 4;
const BUTTON = 52;
/** A tile shows half the body, drawn this much taller than the tile: the legs for a leg exercise, else the torso. */
const TILE_ZOOM = 2.2;
const legs: Muscle[] = ['quads', 'hamstrings', 'glutes', 'adductors', 'calves'];
const WHITE = '#FFFFFF';
const SOFT = 'rgba(255, 255, 255, 0.8)';
const MUTED = 'rgba(255, 255, 255, 0.62)';

const buttons: Record<TodayState, string> = {
  progress: 'Resume',
  done: 'View Summary',
  rest: 'Train Anyway',
  first: 'Start',
  back: 'Start',
  ready: 'Start',
};

/** `hex` with an alpha, as rgba. */
const withAlpha = (hex: string, alpha: number) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

type Props = {
  /** Undefined until known, while the card keeps its place. */
  hero: Hero | undefined;
  /** Start, Resume, View Summary or Train Anyway. */
  onButton: () => void;
  /** Pick another workout to start. */
  onSwap: () => void;
  /** 0 at rest, 1 while Start is pressed: the lights swell. */
  pressed: SharedValue<number>;
  /** Scrolled away: the lights and the clock stop. */
  still: boolean;
};

/** Today's workout on the accent's lights: what it is, why, the body it trains, and one button. */
export function TodayHero({ hero, onButton, onSwap, pressed, still }: Props) {
  const c = useColors();
  const look = useGradientBodyLook();
  const low = c.gradient.low;
  const primary = hero && hero.state !== 'rest' && hero.state !== 'done';
  const swappable = hero?.state === 'ready' || hero?.state === 'back' || hero?.state === 'first';

  return (
    <View style={[styles.card, { backgroundColor: c.gradient.base }]}>
      {/* Deep in either theme: white text and a white button sit over all of it. */}
      <GrainyGradient still={still} pressed={pressed} deep />
      {hero && (
        <Animated.View entering={fadeIn(200)}>
          <View
            pointerEvents="none"
            style={[styles.glow, { experimental_backgroundImage: `radial-gradient(${withAlpha(low, 0.2)}, ${withAlpha(low, 0)} 70%)` }]}
          />
          <BodyFigure worked={hero.worked} width={FIGURE_WIDTH} height={FIGURE_HEIGHT} look={look} style={styles.figure} />

          <View style={styles.top}>
            <View style={styles.labelRow}>
              {hero.state === 'progress' && (
                <View style={[styles.live, { backgroundColor: low, boxShadow: `0 0 0 3px ${withAlpha(low, 0.25)}` }]} />
              )}
              {hero.state === 'done' && <Icon ios="checkmark" android="check" size={13} weight="bold" color={low} />}
              {hero.state === 'rest' && <Icon ios="moon.fill" android="bedtime" size={13} color={low} />}
              <Text style={[styles.label, { color: low }]} numberOfLines={1}>
                {hero.label}
              </Text>
            </View>
            <Text accessibilityRole="header" style={styles.name} numberOfLines={2}>
              {hero.name}
            </Text>
            {hero.reason && (
              <Text style={styles.reason} numberOfLines={2}>
                {hero.reason}
              </Text>
            )}
            {hero.startedAt !== undefined ? (
              <Clock since={hero.startedAt} after={hero.meta} ticking={!still} />
            ) : (
              hero.meta && (
                <Text style={styles.meta} numberOfLines={1}>
                  {hero.meta}
                </Text>
              )
            )}
            {hero.progress !== undefined && (
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${Math.round(hero.progress * 100)}%`, backgroundColor: low }]} />
              </View>
            )}
            {hero.best && (
              <View style={styles.best}>
                <Text style={[styles.bestCaption, { color: hero.best.record ? low : MUTED }]} numberOfLines={1}>
                  {hero.best.caption}
                </Text>
                <View style={styles.bestRow}>
                  <Text style={styles.bestValue} numberOfLines={1}>
                    {hero.best.value}
                  </Text>
                  {hero.best.gain && (
                    <View style={[styles.gain, { backgroundColor: withAlpha(low, 0.16) }]}>
                      <Text style={[styles.gainText, { color: low }]}>{hero.best.gain}</Text>
                    </View>
                  )}
                </View>
              </View>
            )}
          </View>

          <Route exercises={hero.exercises} look={look} dim={hero.state === 'rest'} />

          <PressScale
            onPress={onButton}
            pressed={primary ? pressed : undefined}
            style={[styles.button, { backgroundColor: primary ? WHITE : 'rgba(255, 255, 255, 0.14)' }]}>
            {primary && (
              // Material's triangle sits inside a padded square: a size up makes it as tall as the label's capitals.
              <Icon
                ios="play.fill"
                android="play_arrow"
                filled
                size={process.env.EXPO_OS === 'android' ? 20 : 16}
                color={c.accentFill}
              />
            )}
            <Text style={[styles.buttonText, { color: primary ? '#000000' : WHITE }]}>{buttons[hero.state]}</Text>
          </PressScale>

          {swappable && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Choose Another"
              onPress={onSwap}
              style={({ pressed: down }) => [styles.swap, { opacity: down ? 0.6 : 1 }]}>
              <Icon ios="arrow.triangle.2.circlepath" android="autorenew" size={18} weight="semibold" color={WHITE} />
            </Pressable>
          )}
        </Animated.View>
      )}
    </View>
  );
}

/** How long the workout has run, then `after`. */
function Clock({ since, after, ticking }: { since: number; after?: string; ticking: boolean }) {
  const now = useNow(ticking, 1000);
  return (
    <Text style={styles.meta} numberOfLines={1}>
      {[formatDuration((now - since) / 1000), after].filter(Boolean).join(' · ')}
    </Text>
  );
}

const stepNames: Record<Step, string> = { done: 'done', current: 'up now', next: 'to come' };

/** The workout's exercises in order, each as the body lit where it works, along a line. */
function Route({ exercises, look, dim }: { exercises: HeroExercise[]; look: BodyLook; dim: boolean }) {
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const current = exercises.findIndex((exercise) => exercise.step === 'current');

  return (
    <ScrollView
      ref={scroller}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.route, dim && styles.dim]}
      contentContainerStyle={styles.routeRow}
      // The exercise under way comes into view, with two done before it.
      onContentSizeChange={() =>
        scroller.current?.scrollTo({ x: Math.max(0, current - 2) * (TILE + TILE_GAP), animated: false })
      }>
      {exercises.length > 1 && <View style={styles.routeLine} />}
      {exercises.map((exercise, i) => (
        <Tile key={`${exercise.id}-${i}`} exercise={exercise} look={look} />
      ))}
    </ScrollView>
  );
}

/**
 * Where a square tile's figure sits, drawn `height` tall and placed `top` from the tile's top: half the
 * body, the legs for a leg exercise, else the torso. Full-body work and cardio show the whole body.
 */
export function tileFigure(muscle: Muscle, size: number): { height: number; top: number } {
  if (muscle === 'full_body' || muscle === 'cardio') return { height: size, top: 0 };
  const height = size * TILE_ZOOM;
  return { height, top: legs.includes(muscle) ? size - height : -size * 0.18 };
}

function Tile({ exercise, look }: { exercise: HeroExercise; look: BodyLook }) {
  const c = useColors();
  const worked = useMemo(() => exerciseMuscles(exercise.name, exercise.muscle), [exercise.name, exercise.muscle]);
  const { height, top } = tileFigure(exercise.muscle, TILE);
  const background =
    exercise.step === 'done'
      ? withAlpha(c.accentBright, 0.22)
      : exercise.step === 'current'
        ? 'rgba(255, 255, 255, 0.16)'
        : 'rgba(255, 255, 255, 0.08)';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${withoutEquipment(exercise.name)}, ${stepNames[exercise.step]}`}
      onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: exercise.id } })}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <View style={[styles.tile, { backgroundColor: background }]}>
        <BodyFigure worked={worked} width={TILE} height={height} look={look} style={{ position: 'absolute', top }} />
        {exercise.step === 'current' && <View style={[StyleSheet.absoluteFill, styles.current]} />}
      </View>
      {exercise.step === 'done' && (
        <View style={[styles.tick, { backgroundColor: c.accentBright }]}>
          <Icon ios="checkmark" android="check" size={10} weight="heavy" color="#000000" />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.md,
    minHeight: 436,
    borderRadius: radius.hero,
    borderCurve: 'continuous',
    overflow: 'hidden',
    paddingHorizontal: PAD_X,
    paddingTop: PAD_TOP,
    paddingBottom: PAD_BOTTOM,
  },
  // Placed against the card's edges, from inside its padding.
  glow: { position: 'absolute', top: 30 - PAD_TOP, right: -10 - PAD_X, width: 200, height: 220 },
  figure: { position: 'absolute', top: 12 - PAD_TOP, right: 18 - PAD_X },
  top: { minHeight: 252, marginRight: FIGURE_WIDTH - 24 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 16 },
  live: { width: 8, height: 8, borderRadius: 4 },
  label: { fontSize: 13, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase' },
  name: { color: WHITE, fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.34, marginTop: 8 },
  reason: { color: SOFT, fontSize: 15, lineHeight: 20, marginTop: 4 },
  meta: { color: SOFT, fontSize: 15, lineHeight: 20, marginTop: 2, fontVariant: ['tabular-nums'] },
  track: { marginTop: 14, height: 6, borderRadius: 3, backgroundColor: 'rgba(255, 255, 255, 0.16)', overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  best: { marginTop: 22 },
  bestCaption: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  bestRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2 },
  bestValue: { flexShrink: 1, color: WHITE, fontSize: 22, lineHeight: 28, fontWeight: '600', fontVariant: ['tabular-nums'] },
  gain: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill },
  gainText: { fontSize: 13, lineHeight: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  route: { marginTop: 16, marginHorizontal: -PAD_X, height: TILE + TICK_ROOM, flexGrow: 0 },
  routeRow: {
    flexGrow: 1,
    justifyContent: 'space-between',
    gap: TILE_GAP,
    paddingTop: TICK_ROOM,
    paddingHorizontal: PAD_X,
  },
  routeLine: {
    position: 'absolute',
    top: TICK_ROOM + TILE / 2 - 1,
    left: PAD_X + TILE / 2,
    right: PAD_X + TILE / 2,
    height: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  dim: { opacity: 0.45 },
  tile: { width: TILE, height: TILE, borderRadius: 15, borderCurve: 'continuous', overflow: 'hidden' },
  current: { borderWidth: 2, borderColor: WHITE, borderRadius: 15, borderCurve: 'continuous' },
  tick: {
    position: 'absolute',
    top: -TICK_ROOM,
    right: -TICK_ROOM,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    marginTop: 14,
    height: BUTTON,
    borderRadius: BUTTON / 2,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  buttonText: { fontSize: 17, fontWeight: '600' },
  swap: {
    position: 'absolute',
    top: 12 - PAD_TOP,
    right: 12 - PAD_X,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
