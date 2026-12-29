import { useState, type ComponentRef, type Ref } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import Animated, {
  interpolateColor,
  measure,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  type AnimatedRef,
  type MeasuredDimensions,
} from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { goes } from '@/lib/onboarding/change';
import { nameOf, type Page } from '@/lib/onboarding/layout';
import { heavyWidth } from '@/lib/system-font';

import type { Words } from '../use-run';

/** How close its letters stand. */
const CLOSE = 0.045;
/** How many times as wide as the page the field is. Android scrolls it for what doesn't fit, and leaves it there once that does. */
const FIELD = process.env.EXPO_OS === 'android' ? 7 : 1;

/** How large a name is written, on one line over the line that's drawn. */
function sizeOf(name: string, page: Page): number {
  const { size } = nameOf(page);
  const wide = heavyWidth(name, size) - CLOSE * size * name.length;
  return Math.min(size, (size * (page.wide - 8)) / Math.max(1, wide));
}

type Props = {
  /** The page over its keyboard. */
  page: Page;
  name: string;
  /** What's written goes on to Today by itself, as soon as they do. */
  glides: boolean;
  words: Words;
  input: Ref<ComponentRef<typeof TextInput>>;
  onChange: (name: string) => void;
  onDone: () => void;
};

/** Their name, as large as it goes, on a line. One that isn't typed here needs a `key` of its own. */
export function Name({ page, name, glides, words: { to }, input, onChange, onDone }: Props) {
  const paper = usePaper();
  const { top, tall } = nameOf(page);
  const size = sizeOf(name, page);
  // The field keeps what's typed itself: iOS loses a letter that's typed just as its text is handed back to it.
  const [opened] = useState(name);
  const there = useAnimatedStyle(() => ({ opacity: glides && to.get() === 'today' ? 0 : 1 }));
  return (
    <Animated.View style={[styles.line, { left: page.side, width: page.wide, top, height: tall }, there]}>
      <TextInput
        ref={input}
        defaultValue={opened}
        onChangeText={onChange}
        onSubmitEditing={onDone}
        submitBehavior="submit"
        accessibilityLabel="Your name"
        allowFontScaling={false}
        autoCapitalize="words"
        autoComplete="name-given"
        autoCorrect={false}
        cursorColor={paper.ink}
        keyboardAppearance="dark"
        maxLength={40}
        returnKeyType="next"
        selectionColor={paper.ink}
        textContentType="givenName"
        underlineColorAndroid="transparent"
        style={[styles.name, styles.input, { width: page.wide * FIELD, height: tall, fontSize: size, letterSpacing: -CLOSE * size, color: paper.ink }]}
      />
    </Animated.View>
  );
}

/** From here on the greeting has it. */
export const LANDS = 0.86;
/** How close the greeting's letters stand, in points. */
const GREETS = 0.44;

type GlidingProps = {
  page: Page;
  name: string;
  /** The greeting's own, which it comes to. */
  who: AnimatedRef<Animated.View>;
  /** What the greeting's written in: by day the page has turned light by then. */
  ink: string;
  words: Words;
};

/** The page is as light as this where what's written on it turns dark: neither is read there, so it's over at once. */
const TURNS = [0.42, 0.58];

/** What was typed, on its way from its line to the greeting. */
export function Gliding({ page, name, who, ink, words: { from, to, p } }: GlidingProps) {
  const paper = usePaper();
  const wide = useSharedValue(0);
  const lands = useSharedValue<MeasuredDimensions | null>(null);
  const { top, tall } = nameOf(page);
  const size = sizeOf(name, page);
  const left = page.side;
  /** How wide it is, a point of its size. */
  const each = heavyWidth(name, 100) / 100;
  useAnimatedReaction(
    () => to.get() === 'today' && from.get() === 'name',
    (sets) => lands.set(sets ? measure(who) : null),
  );
  const written = useAnimatedStyle(() => ({ color: interpolateColor(goes(p.get()), TURNS, [paper.ink, ink]) }));
  const style = useAnimatedStyle(() => {
    const there = lands.get();
    const own = wide.get();
    const t = p.get() / LANDS;
    if (!there || own === 0 || t >= 1) return { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] };
    const on = goes(t);
    const down = (there.width + GREETS * name.length) / each / size;
    return {
      opacity: 1,
      transform: [
        { translateX: on * (there.pageX - left) },
        // From the middle of the one line to the middle of the other.
        { translateY: on * (there.pageY + there.height / 2 - top - (tall / 2) * down) },
        { scaleX: 1 + (there.width / own - 1) * on },
        { scaleY: 1 + (down - 1) * on },
      ],
    };
  });
  return (
    <Animated.Text
      accessible={false}
      allowFontScaling={false}
      importantForAccessibility="no"
      numberOfLines={1}
      onLayout={(e) => wide.set(e.nativeEvent.layout.width)}
      style={[styles.name, styles.gliding, { left, top, fontSize: size, lineHeight: tall, letterSpacing: -CLOSE * size }, written, style]}>
      {name}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  line: { position: 'absolute' },
  name: { fontWeight: '700' },
  input: { padding: 0, margin: 0, includeFontPadding: false, textAlign: 'left', textAlignVertical: 'center' },
  gliding: { position: 'absolute', pointerEvents: 'none', transformOrigin: 'top left', includeFontPadding: false },
});
