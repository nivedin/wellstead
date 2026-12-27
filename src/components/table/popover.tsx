import * as Haptics from 'expo-haptics';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import type { MenuAction } from '@/components/menu';
import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';

import type { Anchor } from './row';

export type Choice = MenuAction & {
  /** Its choices are shown at once, side by side under its title, in place of a list of their own. */
  grid?: boolean;
};

export type Side = 'left' | 'middle' | 'right';

type Props = {
  choices: (Choice | null | false)[];
  /** What it was opened with, on the page, and the side of the page that's on. */
  anchor: Anchor;
  side: Side;
  /** How high the page is. */
  high: number;
  onClose: () => void;
};

/** How near the page's top and foot it comes, and how far under what opened it its top is. */
const EDGE = { top: 60, foot: 30 };
const UNDER = 4;
/** How far from the page's side. */
const ASIDE = 14;

/**
 * What can be done with a set or an exercise, growing out of what it was opened with. A choice with more to it opens
 * in place; what throws something away is apart, at the end. A tap anywhere else, or back, closes it.
 */
export function Popover({ choices, anchor, side, high, onClose }: Props) {
  const paper = usePaper();
  const c = useColors();
  const still = useReducedMotion();
  const [inside, setInside] = useState<Choice | null>(null);
  const list = (inside?.actions ?? choices).filter((choice): choice is Choice => !!choice);
  const groups = [list.filter((a) => !a.destructive && !a.grid), list.filter((a) => a.grid), list.filter((a) => a.destructive)];

  // It's measured before it's seen: under what opened it, or as far up as it takes to be whole. What's measured is what
  // it grows in, as it's still smaller itself.
  const box = useRef<ComponentRef<typeof View>>(null);
  const [tall, setTall] = useState<number | null>(null);
  useLayoutEffect(() => {
    const { height } = box.current!.getBoundingClientRect();
    if (height !== tall) setTall(height);
  }, [inside, tall]);
  const { fontScale, width: wide } = useWindowDimensions();
  const width = Math.round(WIDTH * Math.min(Math.max(1, fontScale), MAX_TEXT_SCALE));
  const across = { left: { left: ASIDE }, middle: { left: (wide - width) / 2 }, right: { right: ASIDE } }[side];
  const grows = { left: 22, middle: width / 2, right: width - 22 }[side];
  const foot = high - EDGE.foot;
  const y = Math.max(EDGE.top, Math.min(anchor.bottom - UNDER, foot - (tall ?? 0)));

  const open = useSharedValue(0);
  useEffect(() => {
    open.set(withTiming(1, { duration: 240, easing: Easing.bezier(0.32, 0.72, 0, 1) }));
  }, [open]);
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: still ? 1 : 0.88 + 0.12 * open.get() }] }));
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);

  const choose = (choice: Choice) => {
    if (choice.actions) {
      Haptics.selectionAsync();
      setInside(choice);
      return;
    }
    onClose();
    choice.onPress?.();
  };
  const from = Math.max(0, Math.min(tall ?? 0, (anchor.top + anchor.bottom) / 2 - y));

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      {/* What fades is inside what's placed: a view that's coming in stays where it was first, wherever it's put meanwhile. */}
      <View ref={box} collapsable={false} style={[styles.place, { top: y, width, maxHeight: foot - EDGE.top }, across]}>
        <Animated.View entering={fadeIn(140)} exiting={fadeOut(120)} style={styles.shrinks}>
          <Animated.View
            accessibilityRole="menu"
            style={[
              styles.menu,
              {
                backgroundColor: paper.menu,
                boxShadow: paper.menuShadow,
                transformOrigin: `${grows}px ${from}px`,
              },
              grow,
            ]}>
            <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
              {inside && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${inside.title}, Back`}
                  onPress={() => setInside(null)}
                  style={({ pressed }) => [styles.row, pressed && { backgroundColor: paper.press }]}>
                  <Icon ios="chevron.left" android="chevron_left" size={16} weight="semibold" color={paper.dim} />
                  <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.title, styles.back, { color: paper.dim }]}>
                    {inside.title}
                  </Text>
                </Pressable>
              )}
              {groups
                .filter((group) => group.length > 0)
                .map((group, i) => (
                  <View key={i}>
                    {(i > 0 || inside) && <View style={[styles.line, { backgroundColor: paper.line }]} />}
                    {group.map((choice) =>
                      choice.grid ? (
                        <Grid key={choice.title} choice={choice} onChoose={choose} />
                      ) : (
                        <Pressable
                          key={choice.title}
                          accessibilityRole="menuitem"
                          accessibilityLabel={choice.value ? `${choice.title}, ${choice.value}` : choice.title}
                          accessibilityState={{ selected: choice.selected }}
                          onPress={() => choose(choice)}
                          style={({ pressed }) => [styles.row, pressed && { backgroundColor: paper.press }]}>
                          {choice.icon && <Icon {...choice.icon} size={20} color={choice.destructive ? c.destructive : paper.ink} />}
                          <Text
                            numberOfLines={1}
                            maxFontSizeMultiplier={MAX_TEXT_SCALE}
                            style={[styles.title, { color: choice.destructive ? c.destructive : paper.ink }]}>
                            {choice.title}
                          </Text>
                          {choice.value !== undefined && (
                            <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.value, { color: paper.dim }]}>
                              {choice.value}
                            </Text>
                          )}
                          {choice.selected && <Icon ios="checkmark" android="check" size={17} weight="semibold" color={paper.ink} />}
                          {choice.actions && <Icon ios="chevron.right" android="chevron_right" size={14} weight="semibold" color={paper.dim} />}
                        </Pressable>
                      ),
                    )}
                  </View>
                ))}
            </ScrollView>
          </Animated.View>
        </Animated.View>
      </View>
    </View>
  );
}

/** Numbers to choose one of, four to a row. A choice of words among them goes beside the title. */
function Grid({ choice, onChoose }: { choice: Choice; onChoose: (choice: Choice) => void }) {
  const paper = usePaper();
  const all = choice.actions ?? [];
  const words = all.filter((a) => Number.isNaN(Number(a.title)));
  return (
    <View>
      <View style={styles.heading}>
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.small, { color: paper.dim }]}>
          {choice.title}
        </Text>
        {words.map((word) => (
          <Pressable
            key={word.title}
            accessibilityRole="menuitem"
            hitSlop={{ top: 12, bottom: 6, left: 16, right: 14 }}
            onPress={() => onChoose(word)}
            style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
            <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.small, styles.clear, { color: paper.ink }]}>
              {word.title}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.grid}>
        {all
          .filter((a) => !words.includes(a))
          .map((a) => (
            <Pressable
              key={a.title}
              accessibilityRole="menuitem"
              accessibilityLabel={`${choice.title} ${a.title}`}
              accessibilityState={{ selected: a.selected }}
              onPress={() => onChoose(a)}
              style={({ pressed }) => [
                styles.cell,
                a.selected ? { backgroundColor: paper.ink } : pressed && { backgroundColor: paper.press },
              ]}>
              <Text maxFontSizeMultiplier={1.2} style={[styles.number, { color: a.selected ? paper.page : paper.ink }]}>
                {a.title}
              </Text>
            </Pressable>
          ))}
      </View>
    </View>
  );
}

/** How wide it is, with text of the usual size. */
const WIDTH = 256;

const styles = StyleSheet.create({
  place: { position: 'absolute' },
  shrinks: { flexShrink: 1 },
  menu: { borderRadius: 28, borderCurve: 'continuous', flexShrink: 1 },
  list: { padding: 8 },
  line: { height: StyleSheet.hairlineWidth * 2, marginHorizontal: 14, marginVertical: 6 },
  row: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  title: { flex: 1, fontSize: 17, letterSpacing: -0.17 },
  back: { fontSize: 15, fontWeight: '500' },
  value: { fontSize: 17, letterSpacing: -0.17 },
  heading: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 2, paddingBottom: 4 },
  small: { fontSize: 14, lineHeight: 18 },
  clear: { fontWeight: '500' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '25%', height: 44, borderRadius: 20, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  number: { fontSize: 17, fontWeight: '600', letterSpacing: -0.17, fontVariant: ['tabular-nums'] },
});
