import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { useMemo, type ComponentRef, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { BodyFigure } from '@/components/body/body-figure';
import type { BodyLook } from '@/components/body/body-scene';
import { GrainyGradient } from '@/components/grainy-gradient';
import { Icon } from '@/components/icon';
import { spacing, useColors } from '@/constants/theme';
import type { Unit } from '@/db/types';
import { muscleLabel } from '@/lib/labels';
import type { WorkedMuscle } from '@/lib/muscle-progress';
import { formatDuration } from '@/lib/units';

// The app icon's mark, small: stroke 13% of the diameter, 86% drawn, the gap centred at 40° past 12 o'clock.
const MARK = 22;
const MARK_STROKE = Math.max(2, Math.round(MARK * 0.16));
export const MARK_OPEN = 0.86;
const GAP_AT = 40;
// From just past the gap, just under a full turn: from an angle off the quarter marks, Skia can reduce 360° to a point.
const mark = Skia.PathBuilder.Make()
  .addArc(
    { x: MARK_STROKE / 2, y: MARK_STROKE / 2, width: MARK - MARK_STROKE, height: MARK - MARK_STROKE },
    GAP_AT - 90 + 180 * (1 - MARK_OPEN),
    359.9,
  )
  .build();

const BODY_WIDTH = 104;
const BODY_HEIGHT = 190;
/** Muscles named under the workout's name. */
const NAMED = 3;
const MUTED = 'rgba(255, 255, 255, 0.75)';

/** A channel of `hex` at `share` of its brightness, as hex. */
function dim(hex: string, share: number) {
  const channel = (at: number) =>
    Math.round(parseInt(hex.slice(at, at + 2), 16) * share)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

type Props = {
  name: string;
  number: number;
  startedAt: number;
  /** Counted up as the screen opens. */
  seconds: number;
  volume: number;
  sets: number;
  unit: Unit;
  worked: WorkedMuscle[];
  /** How far the mark is drawn, from `MARK_OPEN` to 1. */
  drawn: SharedValue<number>;
  onBody: () => void;
  /** Being drawn into a picture: no control on it. */
  picture: boolean;
  /** The card's view, to draw it into a picture. */
  cardRef: RefObject<ComponentRef<typeof View> | null>;
};

/**
 * The finished workout as a card on the accent's lights, the same in either theme: what Share sends as
 * a picture. Its body opens full screen.
 */
export function FinishCard({
  name,
  number,
  startedAt,
  seconds,
  volume,
  sets,
  unit,
  worked,
  drawn,
  onBody,
  picture,
  cardRef,
}: Props) {
  const c = useColors();
  const look = useMemo<BodyLook>(
    () => ({ clay: dim(c.gradient.left, 0.42), accent: '#EDEDED', background: c.gradient.base, lift: 0.5 }),
    [c.gradient.left, c.gradient.base],
  );
  const date = new Date(startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    // Unflattened, so it can be drawn into a picture.
    <View ref={cardRef} collapsable={false} style={[styles.card, { backgroundColor: c.gradient.base }]}>
      <GrainyGradient deep />
      <View style={styles.top}>
        <View style={styles.brand}>
          <Canvas style={styles.mark}>
            <Path path={mark} style="stroke" strokeWidth={MARK_STROKE} strokeCap="round" color="#FFFFFF" end={drawn} />
          </Canvas>
          <Text style={styles.brandName}>Wellstead</Text>
        </View>
        <Text style={styles.date}>{date}</Text>
      </View>

      <View style={styles.middle}>
        <View style={styles.title}>
          <Text style={styles.number} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
            #{number}
          </Text>
          <Text style={styles.name} numberOfLines={2} maxFontSizeMultiplier={1.3}>
            {name}
          </Text>
          {worked.length > 0 && (
            <Text style={styles.muscles} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {worked
                .slice(0, NAMED)
                .map((w) => muscleLabel[w.muscle])
                .join(' · ')}
            </Text>
          )}
        </View>
        {worked.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Muscles worked"
            onPress={onBody}
            style={({ pressed }) => [styles.body, { opacity: pressed ? 0.7 : 1 }]}>
            <BodyFigure worked={worked} width={BODY_WIDTH} height={BODY_HEIGHT} look={look} />
            <View style={[styles.expand, picture && styles.hidden]}>
              <Icon
                ios="arrow.up.left.and.arrow.down.right"
                android="open_in_full"
                size={13}
                color="#FFFFFF"
                weight="semibold"
              />
            </View>
          </Pressable>
        )}
      </View>

      <View style={styles.stats}>
        <Stat label="Time" value={formatDuration(seconds)} />
        {volume > 0 && <Stat label="Volume" value={`${Math.round(volume).toLocaleString()} ${unit}`} />}
        <Stat label="Sets" value={String(Math.round(sets))} />
      </View>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>
        {value}
      </Text>
      <Text style={styles.statLabel} maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', padding: 20, gap: spacing.md },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  mark: { width: MARK, height: MARK },
  brandName: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  date: { color: MUTED, fontSize: 13 },
  middle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: BODY_HEIGHT + 16 },
  title: { flex: 1, gap: 4 },
  number: {
    color: '#FFFFFF',
    fontSize: 76,
    fontWeight: '800',
    letterSpacing: -2.5,
    fontVariant: ['tabular-nums'],
    lineHeight: 80,
  },
  name: { color: '#FFFFFF', fontSize: 26, fontWeight: '700' },
  muscles: { color: MUTED, fontSize: 15 },
  body: { padding: spacing.sm, borderRadius: 22, backgroundColor: 'rgba(255, 255, 255, 0.06)' },
  expand: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hidden: { opacity: 0 },
  stats: {
    flexDirection: 'row',
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.3)',
  },
  stat: { flex: 1, gap: 2 },
  statValue: { color: '#FFFFFF', fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { color: MUTED, fontSize: 13 },
});
