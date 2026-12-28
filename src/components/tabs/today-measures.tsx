import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';

import { EDGE, Meter, RoundButton, words } from './parts';

/** One of the day's figures. */
type Measure = {
  /** Undefined until known, while its place is kept; or what a tap does, when there's none yet. */
  value: string | undefined;
  unit?: string;
  /** What it is, and what it's measured against or how it's changed. */
  detail: string;
  /** How far along it is. */
  share?: number;
  asks?: boolean;
  onPress?: () => void;
};

type Props = {
  protein: { grams: number | undefined; goal: number; onPress: () => void };
  /** Adds as much again as last time. */
  onProtein: () => void;
  water: Measure;
  /** Adds a glass, and with a long press another amount. */
  onGlass: () => void;
  onGlassLong: () => void;
  glassActions: {
    accessibilityActions: { name: string; label: string }[];
    onAccessibilityAction: (e: AccessibilityActionEvent) => void;
  };
  /** Null when steps are off here. */
  steps: Measure | null;
  weight: Measure;
};

/** Protein, water, steps and body weight: figures as type, each opening its page, and the next of the first two a tap away. */
export function TodayMeasures({ protein, onProtein, water, onGlass, onGlassLong, glassActions, steps, weight }: Props) {
  const { grams, goal, onPress } = protein;
  const eaten = useCounted(grams);
  return (
    <View style={styles.grid}>
      <View style={styles.cell}>
        <Figure
          label="Protein"
          value={eaten?.toLocaleString()}
          unit="g"
          detail={goal > 0 ? `of ${goal} g protein` : 'protein'}
          share={goal > 0 ? (grams ?? 0) / goal : undefined}
          adds
          onPress={onPress}
        />
        <RoundButton icon={{ ios: 'plus', android: 'add' }} label="Log Protein" size={44} onPress={onProtein} onLongPress={onPress} style={styles.more} />
      </View>
      <View style={styles.cell}>
        <Figure label="Water" {...water} adds />
        <RoundButton icon={{ ios: 'plus', android: 'add' }} label="Add a Glass" size={44} onPress={onGlass} onLongPress={onGlassLong} {...glassActions} style={styles.more} />
      </View>
      {steps && (
        <View style={styles.cell}>
          <Figure label="Steps" {...steps} />
        </View>
      )}
      <View style={styles.cell}>
        <Figure label="Weight" {...weight} />
      </View>
    </View>
  );
}

function Figure({ label, value, unit, detail, asks, share, adds, onPress }: Measure & { label: string; adds?: boolean }) {
  const c = useColors();
  const paper = usePaper();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, [value, unit].filter(Boolean).join(' '), detail].filter(Boolean).join(', ')}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={[styles.value, { color: paper.ink }, adds && styles.beside, asks && [styles.asks, { color: c.accent }]]}>
        {value ?? ' '}
        {unit && value !== undefined && <Text style={[styles.unit, { color: paper.dim }]}> {unit}</Text>}
      </Text>
      {share !== undefined && <Meter share={share} style={styles.meter} />}
      <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.small, styles.detail, { color: paper.dim }]}>
        {detail}
      </Text>
    </Pressable>
  );
}

const COUNTS = 420;

/** A figure that runs up to what it has become. */
function useCounted(value: number | undefined): number | undefined {
  const still = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (value === undefined || start === undefined || start === value || still) {
      const now = requestAnimationFrame(() => setShown(value));
      return () => cancelAnimationFrame(now);
    }
    const began = performance.now();
    let frame = requestAnimationFrame(function step() {
      const t = Math.min(1, (performance.now() - began) / COUNTS);
      setShown(Math.round(start + (value - start) * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, still]);
  return shown;
}

const styles = StyleSheet.create({
  grid: { marginTop: 34, paddingHorizontal: EDGE, flexDirection: 'row', flexWrap: 'wrap', columnGap: 26, rowGap: 28 },
  // Two to a line.
  cell: { flexBasis: '40%', flexGrow: 1 },
  more: { position: 'absolute', right: 0, top: 0 },
  // Clear of the button.
  beside: { paddingRight: 50 },
  pressed: { opacity: 0.55 },
  value: { fontSize: 40, lineHeight: 44, fontWeight: '700', letterSpacing: -1.4, fontVariant: ['tabular-nums'] },
  asks: { fontSize: 21, fontWeight: '600', letterSpacing: -0.4 },
  unit: { fontSize: 19, fontWeight: '600', letterSpacing: -0.2 },
  meter: { marginTop: 6, marginBottom: 5 },
  detail: { marginTop: 2 },
});
