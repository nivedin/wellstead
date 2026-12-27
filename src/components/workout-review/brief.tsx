import { StyleSheet, Text, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { riseIn } from '@/lib/motion';
import { briefWords } from '@/lib/workout-review';
import { sentenceText, type BriefSentence } from '@/lib/workout-review-protocol';

/** Between one word coming in and the next. */
export const WORD_MS = 75;

const SIZE = 28;

/** The review in large type: what happened in full ink, the words between dim, and what to do next in the accent. */
export function Brief({ sentences, rise }: { sentences: BriefSentence[]; rise: boolean }) {
  const paper = usePaper();
  const c = useColors();
  const still = useReducedMotion();
  const ink = { fact: paper.ink, joining: paper.faint, next: c.accent };
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={sentences.map((s) => sentenceText(s.parts)).join(' ')}
      style={styles.brief}>
      {briefWords(sentences).map(({ pieces }, i) => (
        <Animated.Text
          key={i}
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          entering={
            rise
              ? riseIn(8, still)
                  .duration(420)
                  .delay(i * WORD_MS)
              : undefined
          }
          style={styles.word}>
          {pieces.map(({ text, kind }, j) => (
            <Text key={j} style={{ color: ink[kind] }}>
              {text}
            </Text>
          ))}
        </Animated.Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  brief: { flexDirection: 'row', flexWrap: 'wrap', columnGap: SIZE * 0.24 },
  word: { fontSize: SIZE, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
});
