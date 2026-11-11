import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { cubicBezier, FadeIn, FadeInDown, ReduceMotion, useReducedMotion } from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { accents, type AccentId } from '@/constants/accents';
import { radius, spacing, useColors } from '@/constants/theme';

/** White at the strengths text and surfaces take on the gradient, whatever the theme. */
export const onGradient = {
  text: '#FFFFFF',
  secondary: 'rgba(255, 255, 255, 0.7)',
  faint: 'rgba(255, 255, 255, 0.4)',
  surface: 'rgba(255, 255, 255, 0.12)',
  line: 'rgba(255, 255, 255, 0.28)',
};

const ease = cubicBezier(0.23, 1, 0.32, 1);

/** A bar per step, filled up to the one showing. */
export function StepBars({ count, at }: { count: number; at: number }) {
  return (
    <View style={styles.bars} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: count, now: at + 1 }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.bar, { backgroundColor: onGradient.line }]}>
          <Animated.View style={[styles.barFill, fade(i <= at, 300), { backgroundColor: onGradient.text }]} />
        </View>
      ))}
    </View>
  );
}

const CHOICE = 44;
const CHOICE_PAD = 4;

/** One choice from a few, side by side on the gradient: a white pill slides to the chosen one. */
export function Choice<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; title: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const each = (width - CHOICE_PAD * 2) / options.length;
  const at = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  return (
    <View
      accessibilityRole="radiogroup"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.choice, { backgroundColor: onGradient.surface }]}>
      {/* Shown once there's a width to place it by, so it opens on the chosen one and slides from there. */}
      {width > 0 && (
        <Animated.View
          style={[
            styles.choicePill,
            {
              width: each,
              backgroundColor: onGradient.text,
              transform: [{ translateX: at * each }],
              transitionProperty: 'transform',
              transitionDuration: 240,
              transitionTimingFunction: ease,
            },
          ]}
        />
      )}
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: chosen }}
            onPress={() => {
              if (chosen) return;
              Haptics.selectionAsync();
              onChange(option.value);
            }}
            style={styles.choiceOption}>
            {/* Two layers that fade across: the pill arrives under white text, and it mustn't vanish on it. */}
            <Animated.Text {...fits} style={[styles.choiceTitle, fade(!chosen), { color: onGradient.text }]}>
              {option.title}
            </Animated.Text>
            <Animated.Text
              {...fits}
              importantForAccessibility="no"
              style={[styles.choiceTitle, styles.over, fade(chosen), { color: c.accentFill }]}>
              {option.title}
            </Animated.Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A title stays on its one line in a third of the width, however large the phone's text is set. */
const fits = {
  numberOfLines: 1,
  maxFontSizeMultiplier: 1.2,
  adjustsFontSizeToFit: true,
  minimumFontScale: 0.8,
} as const;

/** For an animated view: it fades as `shown` changes. */
const fade = (shown: boolean, duration = 200) =>
  ({ opacity: shown ? 1 : 0, transitionProperty: 'opacity', transitionDuration: duration }) as const;

/**
 * A fade in that Reduce Motion leaves be: it asks for less movement, not for no fading. Left to it,
 * Reanimated ends an entering animation as it starts, and on Android the view can stay unseen.
 */
export const fadeIn = (duration: number) => FadeIn.duration(duration).reduceMotion(ReduceMotion.Never);

/** Fades in coming up `by` into place, or with Reduce Motion (`still`) where it is. */
export const riseIn = (by: number, still: boolean) =>
  FadeInDown.reduceMotion(ReduceMotion.Never).withInitialValues({ transform: [{ translateY: still ? 0 : by }] });

/** A daily goal on a tile of its own: its name, its value large, and a step down or up. */
export function GoalTile({
  label,
  icon,
  value,
  onLess,
  onMore,
}: {
  label: string;
  icon: IconName;
  value: string;
  /** Left out at the least it can be, as `onMore` is at the most. */
  onLess?: () => void;
  onMore?: () => void;
}) {
  const still = useReducedMotion();
  const step = (title: string, symbol: IconName, onPress?: () => void) => (
    <PressScale
      accessibilityLabel={`${title} ${label}`}
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      hitSlop={6}
      scale={0.9}
      onPress={() => {
        Haptics.selectionAsync();
        onPress?.();
      }}
      style={[styles.step, { backgroundColor: onGradient.surface, opacity: onPress ? 1 : 0.35 }]}>
      <Icon ios={symbol.ios} android={symbol.android} size={20} color={onGradient.text} />
    </PressScale>
  );
  return (
    <View style={[styles.tile, { backgroundColor: onGradient.surface }]}>
      <View style={styles.tileLabel}>
        <Icon ios={icon.ios} android={icon.android} size={16} color={onGradient.secondary} />
        <Text style={[styles.tileName, { color: onGradient.secondary }]}>{label}</Text>
      </View>
      <Animated.Text
        key={value}
        entering={riseIn(6, still).duration(220)}
        accessibilityLabel={`${label}, ${value}`}
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[styles.tileValue, { color: onGradient.text }]}>
        {value}
      </Animated.Text>
      <View style={styles.steps}>
        {step('Lower', { ios: 'minus', android: 'remove' }, onLess)}
        {step('Raise', { ios: 'plus', android: 'add' }, onMore)}
      </View>
    </View>
  );
}

const ids = Object.keys(accents) as AccentId[];
const SWATCH = 52;
const HALO = SWATCH + 14;

/** The accents four to a row, each as it glows on the gradient, the chosen one ringed. */
export function Swatches({ value, onChange }: { value: AccentId; onChange: (id: AccentId) => void }) {
  return (
    <View accessibilityRole="radiogroup" style={styles.swatches}>
      {ids.map((id) => {
        const chosen = id === value;
        return (
          <PressScale
            key={id}
            scale={0.9}
            accessibilityRole="radio"
            accessibilityLabel={accents[id].name}
            accessibilityState={{ checked: chosen }}
            onPress={() => {
              if (chosen) return;
              Haptics.selectionAsync();
              onChange(id);
            }}
            style={styles.swatchCell}>
            <Animated.View style={[styles.halo, fade(chosen), { borderColor: onGradient.text }]} />
            <View style={[styles.swatch, { backgroundColor: accents[id].gradient.right }]} />
          </PressScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: 'row', gap: 6, paddingLeft: spacing.sm, paddingRight: spacing.md },
  bar: { flex: 1, height: 3, borderRadius: radius.pill, overflow: 'hidden' },
  barFill: { flex: 1, borderRadius: radius.pill },
  choice: {
    height: CHOICE,
    flexDirection: 'row',
    padding: CHOICE_PAD,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
  },
  choicePill: {
    position: 'absolute',
    top: CHOICE_PAD,
    bottom: CHOICE_PAD,
    left: CHOICE_PAD,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
  },
  choiceOption: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  choiceTitle: { fontSize: 15, fontWeight: '600', paddingHorizontal: 6 },
  over: { position: 'absolute' },
  tile: {
    flex: 1,
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radius.sheet,
    borderCurve: 'continuous',
  },
  tileLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tileName: { fontSize: 15, fontWeight: '600' },
  tileValue: { fontSize: 26, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.4 },
  steps: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xs },
  step: {
    width: 56,
    height: 40,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.sm },
  swatchCell: { width: '25%', height: HALO + 4, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: SWATCH, height: SWATCH, borderRadius: radius.pill },
  halo: { position: 'absolute', width: HALO, height: HALO, borderRadius: radius.pill, borderWidth: 2.5 },
});
