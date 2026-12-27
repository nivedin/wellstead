import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { useAtTop, usePage } from '@/components/page/page';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import type { Part } from '@/lib/ai-sentences';
import { fadeIn, fadeOut, riseIn } from '@/lib/motion';

type WorkingProps = {
  /** What Claude's at: "Building your program". */
  label: string;
  /** What it was asked, a sentence after another. */
  lines: Part[][];
  /** What it goes by, one at a time at the foot, under how much of it there is. */
  from?: string;
  names?: string[];
};

/** While Claude's at it. A light comes and goes under it for as long as that takes. */
export function Working({ label, lines, from, names = [] }: WorkingProps) {
  const c = useColors();
  const still = useReducedMotion();
  const { heading, end, tall } = usePage();
  useAtTop();
  const glow = useSharedValue(1);
  useEffect(() => {
    if (still) return;
    glow.set(withRepeat(withTiming(0.35, { duration: BREATH, easing: Easing.inOut(Easing.ease) }), -1, true));
    return () => cancelAnimation(glow);
  }, [still, glow]);
  const lit = useAnimatedStyle(() => ({ opacity: glow.get() }));
  const size = lines.length > 1 ? 26 : 34;
  return (
    <Animated.View entering={fadeIn(260)} style={styles.fill}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.light,
          {
            height: tall * 0.6,
            experimental_backgroundImage: `radial-gradient(ellipse 90% 78% at 50% 100%, ${c.accent}3D, ${c.accent}00)`,
          },
          lit,
        ]}
      />
      <View style={[styles.said, { paddingTop: heading }]}>
        <Note text={label} dot={lit} />
        {lines.map((line, i) => (
          <Sentence key={i} parts={line} size={size} rise delay={i * 400} />
        ))}
      </View>
      <View style={[styles.foot, { paddingBottom: end }]}>
        {from && names.length > 0 && <Note text={from} />}
        <Cycle names={names} />
      </View>
    </Animated.View>
  );
}

/** Claude didn't get there: what was wanted, and why it isn't here. */
export function Stopped({ note, parts }: { note?: string; parts: Part[] }) {
  const { heading } = usePage();
  useAtTop();
  return (
    <Animated.View entering={fadeIn(260)} style={[styles.fill, styles.said, { paddingTop: heading }]}>
      {note && <Note text={note} />}
      <Sentence parts={parts} size={34} />
    </Animated.View>
  );
}

/** A quiet line over what's large. */
function Note({ text, dot }: { text: string; dot?: object }) {
  const c = useColors();
  const paper = usePaper();
  return (
    <View style={styles.note}>
      {dot && <Animated.View style={[styles.dot, { backgroundColor: c.accent }, dot]} />}
      <Text style={[words.text, { color: paper.dim }]}>{text}</Text>
    </View>
  );
}

type SentenceProps = { parts: Part[]; size: number; rise?: boolean; delay?: number };

/** A sentence in large type whose facts are in full ink. It comes in a word at a time, or with Reduce Motion fades in where it is. */
function Sentence({ parts, size, rise = false, delay = 0 }: SentenceProps) {
  const paper = usePaper();
  const still = useReducedMotion();
  const type = { fontSize: size, lineHeight: Math.round(size * 1.22), letterSpacing: -size / 34 };
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={parts.map((p) => p.text).join('')}
      style={[styles.sentence, { columnGap: size * 0.24 }]}>
      {toWords(parts).map((word, i) => (
        <Animated.Text
          key={i}
          maxFontSizeMultiplier={HEADING_SCALE}
          entering={
            rise
              ? riseIn(8, still)
                  .duration(500)
                  .delay(delay + i * 45)
              : undefined
          }
          style={[styles.word, type]}>
          {word.map((piece, j) => (
            <Text key={j} style={{ color: piece.strong ? paper.ink : paper.dim }}>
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
  const all: Part[][] = [];
  let fresh = true;
  for (const part of parts) {
    for (const token of part.text.split(/(\s+)/)) {
      if (!token) continue;
      if (/^\s+$/.test(token)) {
        fresh = true;
      } else if (fresh) {
        all.push([{ text: token, strong: part.strong }]);
        fresh = false;
      } else {
        all[all.length - 1].push({ text: token, strong: part.strong });
      }
    }
  }
  return all;
}

/** One name at a time, each fading into the next. */
function Cycle({ names }: { names: string[] }) {
  const paper = usePaper();
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (names.length < 2) return;
    const timer = setInterval(() => setAt((i) => (i + 1) % names.length), NEXT);
    return () => clearInterval(timer);
  }, [names.length]);
  if (names.length === 0) return null;
  return (
    <View style={styles.cycle}>
      <Animated.Text
        key={at}
        entering={fadeIn(400)}
        exiting={fadeOut(300)}
        numberOfLines={1}
        maxFontSizeMultiplier={HEADING_SCALE}
        style={[styles.name, { color: paper.ink }]}>
        {names[at]}
      </Animated.Text>
    </View>
  );
}

const BREATH = 1700;
const NEXT = 1600;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  light: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  said: { paddingHorizontal: EDGE, gap: 22 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  sentence: { flexDirection: 'row', flexWrap: 'wrap' },
  word: { fontWeight: '700' },
  foot: { marginTop: 'auto', paddingHorizontal: EDGE, gap: 6 },
  cycle: { height: 34, justifyContent: 'center' },
  name: {
    position: 'absolute',
    left: 0,
    right: 0,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.7,
  },
});
