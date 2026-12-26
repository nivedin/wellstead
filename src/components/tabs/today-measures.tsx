import { Pressable, StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';

import { EDGE, Meter, RoundButton, words } from './parts';

/** One of the three. */
type Measure = {
  /** Its figure, undefined until known, while its place is kept; or what a tap does, when there's none yet. */
  value: string | undefined;
  unit?: string;
  /** What that's measured against, or how it's changed. */
  detail?: string;
  /** How far along it is. */
  share?: number;
  asks?: boolean;
  onPress?: () => void;
};

type Props = {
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

/** Water, steps and body weight: three quiet figures, each opening its page, and a glass of water a tap away. */
export function TodayMeasures({ water, onGlass, onGlassLong, glassActions, steps, weight }: Props) {
  return (
    <View style={styles.row}>
      <View style={styles.water}>
        <Figure label="Water" {...water} />
        <RoundButton
          icon={{ ios: 'plus', android: 'add' }}
          label="Add a Glass"
          size={44}
          onPress={onGlass}
          onLongPress={onGlassLong}
          {...glassActions}
          style={styles.glass}
        />
      </View>
      {steps && <Figure label="Steps" {...steps} />}
      <Figure label="Weight" {...weight} />
    </View>
  );
}

function Figure({ label, value, unit, detail, asks, share, onPress }: Measure & { label: string }) {
  const c = useColors();
  const paper = usePaper();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, [value, unit].filter(Boolean).join(' '), detail].filter(Boolean).join(', ')}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.figure, pressed && styles.pressed]}>
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.small, { color: paper.dim }]}>
        {label}
      </Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={[styles.value, { color: paper.ink }, asks && [styles.asks, { color: c.accent }]]}>
        {value ?? ' '}
        {unit && value !== undefined && <Text style={[styles.unit, { color: paper.dim }]}> {unit}</Text>}
      </Text>
      {share !== undefined ? <Meter share={share} style={styles.meter} /> : <View style={styles.meter} />}
      <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.small, { color: paper.dim }]}>
        {detail ?? ' '}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { marginTop: 34, paddingHorizontal: EDGE, flexDirection: 'row', gap: 26 },
  water: { flexGrow: 1.5, flexShrink: 1, flexBasis: 0, flexDirection: 'row', gap: 10 },
  // Beside the figure, not the label over it.
  glass: { marginTop: 15 },
  figure: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  pressed: { opacity: 0.55 },
  value: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  asks: { fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  unit: { fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  meter: { height: 3, marginTop: 5, marginBottom: 6 },
});
