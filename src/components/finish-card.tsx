import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { BodyFigure } from '@/components/body/body-figure';
import { useGradientBodyLook } from '@/components/body/body-look';
import { BrandMark, MARK_ASPECT } from '@/components/brand-mark';
import { GrainyGradient } from '@/components/grainy-gradient';
import { Icon } from '@/components/icon';
import { spacing, useColors } from '@/constants/theme';
import type { Unit } from '@/db/types';
import { muscleLabel } from '@/lib/labels';
import type { WorkedMuscle } from '@/lib/muscle-progress';
import { formatDuration } from '@/lib/units';

/** The brand's name beside the mark, which is as tall as its capitals (the system font's are 0.705 of the size). */
const NAME = 14;
/** How far the name follows the text size, and the mark with it. */
const NAME_GROWS = 1.3;

const BODY_WIDTH = 104;
const BODY_HEIGHT = 190;
/** Muscles named under the workout's name. */
const NAMED = 3;
const MUTED = 'rgba(255, 255, 255, 0.75)';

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
  /** 0 to 1: the mark's slabs come up, the reps in order. */
  reps: SharedValue<number>;
  onBody: () => void;
};

/** The finished workout as a card on the accent's lights, the same in either theme. Its body opens full screen. */
export function FinishCard({ name, number, startedAt, seconds, volume, sets, unit, worked, reps, onBody }: Props) {
  const c = useColors();
  const look = useGradientBodyLook();
  const { fontScale } = useWindowDimensions();
  const mark = NAME * Math.min(fontScale, NAME_GROWS) * 0.705 * MARK_ASPECT;
  const date = new Date(startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    <View style={[styles.card, { backgroundColor: c.gradient.base }]}>
      <GrainyGradient deep />
      <View style={styles.top}>
        <View style={styles.brand}>
          <BrandMark size={mark} color="#FFFFFF" reps={reps} />
          <Text style={styles.brandName} maxFontSizeMultiplier={NAME_GROWS}>
            Wellstead
          </Text>
        </View>
        <Text style={styles.date} maxFontSizeMultiplier={NAME_GROWS}>
          {date}
        </Text>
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
            <View style={styles.expand}>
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
  brandName: { color: '#FFFFFF', fontSize: NAME, fontWeight: '700' },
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
