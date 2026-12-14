import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { GrainyGradient } from '@/components/grainy-gradient';
import { radius, useColors } from '@/constants/theme';
import type { Part } from '@/lib/ai-sentences';
import { fadeIn, fadeOut, riseIn } from '@/lib/motion';

/** White on the gradient; what joins the facts is dimmer, so the facts read first. */
const STRONG = '#FFFFFF';
const DIM = 'rgba(255,255,255,0.46)';
const RULE = 'rgba(255,255,255,0.18)';

/**
 * The accent's gradient as a card, for what Claude is working on and what it answers. Its lights drift; once
 * something has gone wrong they stop and dim.
 */
export function AiCard({
  children,
  failed = false,
  style,
}: {
  children: ReactNode;
  failed?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  return (
    <View style={[styles.card, style]}>
      <GrainyGradient deep still={failed} />
      {failed && <View style={[StyleSheet.absoluteFill, styles.dim, { backgroundColor: c.gradient.base }]} />}
      <View style={styles.inside}>{children}</View>
    </View>
  );
}

/** The small line at the top of the card, with a dot that pulses while Claude works. */
export function AiEyebrow({ label, working = false }: { label: string; working?: boolean }) {
  const c = useColors();
  const still = useReducedMotion();
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (!working || still) return;
    pulse.set(withRepeat(withTiming(0.35, { duration: 800, easing: Easing.inOut(Easing.ease) }), -1, true));
    return () => cancelAnimation(pulse);
  }, [working, still, pulse]);

  const dot = useAnimatedStyle(() => ({ opacity: pulse.get(), transform: [{ scale: 0.8 + 0.2 * pulse.get() }] }));

  return (
    <View style={styles.eyebrow}>
      {working && <Animated.View style={[styles.dot, { backgroundColor: c.gradient.low }, dot]} />}
      <Text style={[styles.eyebrowText, { color: c.gradient.low }]}>{label}</Text>
    </View>
  );
}

/**
 * A sentence in large type, its facts in white. It comes in a word at a time when `rise` is set, once; with
 * Reduce Motion it fades in where it is.
 */
export function AiSentence({
  parts,
  size = 30,
  rise = false,
  delay = 0,
}: {
  parts: Part[];
  size?: number;
  rise?: boolean;
  delay?: number;
}) {
  const still = useReducedMotion();
  const words = toWords(parts);
  const type = { fontSize: size, lineHeight: Math.round(size * 1.22), letterSpacing: -size / 50 };
  const space = size * 0.26;
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={parts.map((p) => p.text).join('')}
      style={[styles.sentence, { columnGap: space }]}>
      {words.map((word, i) => (
        <Animated.Text
          key={i}
          entering={
            rise
              ? riseIn(8, still)
                  .duration(500)
                  .delay(delay + i * 45)
              : undefined
          }
          style={[styles.word, type]}>
          {word.map((piece, j) => (
            <Text key={j} style={{ color: piece.strong ? STRONG : DIM }}>
              {piece.text}
            </Text>
          ))}
        </Animated.Text>
      ))}
    </View>
  );
}

/** The sentence's words, each in pieces where it changes from fact to not: "cables" and "." make one word. */
function toWords(parts: Part[]): Part[][] {
  const words: Part[][] = [];
  let fresh = true;
  for (const part of parts) {
    for (const token of part.text.split(/(\s+)/)) {
      if (!token) continue;
      if (/^\s+$/.test(token)) {
        fresh = true;
      } else if (fresh) {
        words.push([{ text: token, strong: part.strong }]);
        fresh = false;
      } else {
        words[words.length - 1].push({ text: token, strong: part.strong });
      }
    }
  }
  return words;
}

/** One name at a time from `names`, each fading into the next. */
export function AiCycle({ names }: { names: string[] }) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (names.length < 2) return;
    const timer = setInterval(() => setAt((i) => (i + 1) % names.length), CYCLE_MS);
    return () => clearInterval(timer);
  }, [names.length]);
  if (names.length === 0) return null;
  return (
    <View style={styles.cycle}>
      <Animated.Text key={at} entering={fadeIn(400)} exiting={fadeOut(300)} numberOfLines={1} style={styles.cycleText}>
        {names[at]}
      </Animated.Text>
    </View>
  );
}

/** A hairline across the card. */
export function AiRule() {
  return <View style={styles.rule} />;
}

/** Secondary text on the card. */
export function AiNote({ children }: { children: ReactNode }) {
  const c = useColors();
  return <Text style={[styles.note, { color: c.gradient.low }]}>{children}</Text>;
}

/** The card's one button: a white pill. */
export function AiButton({ title, onPress }: { title: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { opacity: pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
      ]}>
      <Text style={[styles.buttonText, { color: c.gradient.base }]}>{title}</Text>
    </Pressable>
  );
}

const CYCLE_MS = 1600;

const styles = StyleSheet.create({
  card: { borderRadius: radius.hero, borderCurve: 'continuous', overflow: 'hidden' },
  dim: { opacity: 0.6 },
  inside: { flex: 1, padding: 28 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  eyebrowText: { fontSize: 15, fontWeight: '600' },
  sentence: { flexDirection: 'row', flexWrap: 'wrap' },
  word: { fontWeight: '600' },
  cycle: { height: 26, justifyContent: 'center' },
  cycleText: {
    position: 'absolute',
    left: 0,
    right: 0,
    color: STRONG,
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: RULE },
  note: { fontSize: 15 },
  button: { height: 52, borderRadius: 26, backgroundColor: STRONG, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 17, fontWeight: '600' },
});
