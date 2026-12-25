import { Pressable, StyleSheet, Text, View } from 'react-native';

import { HeartGlyph } from '@/components/heart-line';
import { useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';

import { usePaper } from './paper';

/** What stands between − and +. */
export function Reps({ reps, word, onPress }: { reps: number | null; word: string; onPress: () => void }) {
  const paper = usePaper();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${reps ?? 0} ${word}`}
      hitSlop={{ left: 24, right: 24 }}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      <Figure text={String(reps ?? 0)} word={word} size={80} color={paper.ink} faint={reps == null} />
    </Pressable>
  );
}

/** A figure in the middle of its row, with its word beside it. */
export function Figure({
  text,
  word,
  size,
  color,
  faint,
}: {
  text: string;
  word: string;
  size: 80 | 46;
  color: string;
  faint?: boolean;
}) {
  const paper = usePaper();
  return (
    <View style={styles.own}>
      <Text
        allowFontScaling={false}
        style={[size === 80 ? styles.big : styles.small, styles.figure, { color, opacity: faint ? 0.4 : 1 }]}>
        {text}
      </Text>
      <View style={styles.beside}>
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={[styles.word, size === 80 ? styles.bigWord : styles.smallWord, { color: paper.dim }]}>
          {word}
        </Text>
      </View>
    </View>
  );
}

/** The plates on each side, largest first. */
export function Side({ plates }: { plates: number[] }) {
  const paper = usePaper();
  return (
    <View accessible style={styles.side}>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={[styles.plates, { color: paper.ink }]}>
        {plates.length > 0 ? plates.join(' + ') : 'Empty bar'}
      </Text>
      {plates.length > 0 && (
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.each, { color: paper.dim }]}>
          each side
        </Text>
      )}
    </View>
  );
}

/** The heart rate a watch is measuring. */
export function Heart({ bpm }: { bpm: number }) {
  const c = useColors();
  return (
    <View accessible accessibilityLabel={`Heart rate ${bpm}`} style={styles.heart}>
      <HeartGlyph size={27} colors={[c.heartHot, c.heart, c.heartDeep]} color={c.heart} />
      <Text allowFontScaling={false} style={[styles.bpm, { color: c.heartText }]}>
        {bpm}
      </Text>
    </View>
  );
}

/** How long the workout took and how many sets were done. */
export function Sums({ sums }: { sums: { value: number; word: string }[] }) {
  const paper = usePaper();
  return (
    <View style={styles.sums}>
      {sums.map(({ value, word }) => (
        <View key={word} accessible accessibilityLabel={`${value} ${word}`} style={styles.sum}>
          <Text allowFontScaling={false} style={[styles.small, styles.figure, { color: paper.ink }]}>
            {value}
          </Text>
          <Text allowFontScaling={false} style={[styles.sumWord, { color: paper.dim }]}>
            {word}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  own: { flexDirection: 'row' },
  figure: { fontWeight: '700', fontVariant: ['tabular-nums'], textAlign: 'center' },
  // Taller than their row, which would cut them short without a height of their own.
  big: { fontSize: 80, lineHeight: 96, height: 96, letterSpacing: -2.4 },
  small: { fontSize: 46, lineHeight: 56, height: 56, letterSpacing: -1.4 },
  // The word takes no room of its own, so the figure stays in the middle.
  beside: { width: 0, justifyContent: 'flex-end' },
  word: { width: 80, fontWeight: '600' },
  bigWord: { fontSize: 20, marginBottom: 16, marginLeft: 8 },
  smallWord: { fontSize: 18, marginBottom: 8, marginLeft: 7 },
  side: { alignItems: 'center', paddingHorizontal: 12, maxWidth: '100%' },
  plates: { fontSize: 20, lineHeight: 26, fontWeight: '600' },
  each: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  heart: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bpm: { fontSize: 40, fontWeight: '700', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  sums: { flexDirection: 'row', gap: 40 },
  sum: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  sumWord: { fontSize: 20, fontWeight: '600' },
});
