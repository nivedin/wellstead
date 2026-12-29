import type { ComponentProps, ComponentRef, ReactNode, Ref } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { Glides } from '@/components/glide/glide';
import { Icon, type IconName } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { useColors } from '@/constants/theme';
import { APART } from '@/lib/tabs/fit';

/** How far a tab's words stand from the sides of the screen. */
export const EDGE = 20;
/** How far a heading, and anything as large, follows the phone's text size. */
export const HEADING_SCALE = 1.4;

/** How many characters a line so wide has room for, about: `size` is its text's. */
export function useRoom(wide: number, size: number): number {
  const { fontScale } = useWindowDimensions();
  return Math.floor(wide / (size * 0.485 * fontScale));
}

/** With large text a line that would be cut short takes more of them. */
export const useLines = (most = 3) => (useWindowDimensions().fontScale > 1.25 ? most : 1);

type SectionProps = {
  title: string;
  /** What its title is on the page it opens: see `Glides`. */
  as?: string;
  /** Said more quietly after the title: "16 sets". */
  detail?: string;
  /** The heading opens more, and says so. */
  onPress?: () => void;
  /** What it opens is a menu to choose from, that hangs from this. */
  chooses?: Ref<ComponentRef<typeof View>>;
  /** With more room to itself, and its detail at the far side. */
  wide?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/** A part of a tab: its heading, then what's in it, on the page itself. */
export function Section({ title, as, detail, onPress, chooses, wide = false, style, children }: SectionProps) {
  const paper = usePaper();
  const more = onPress && (
    <View style={[styles.more, wide && styles.beside]}>
      {chooses ? (
        <Icon ios="chevron.down" android="keyboard_arrow_down" size={16} weight="semibold" color={paper.faint} />
      ) : (
        <Icon ios="chevron.right" android="chevron_right" size={16} weight="semibold" color={paper.faint} />
      )}
    </View>
  );
  const heading = (
    <View style={[styles.heading, wide && styles.over]}>
      <Glides as={as ?? null} style={styles.shrink}>
        <Text
          accessibilityRole={onPress ? undefined : 'header'}
          maxFontSizeMultiplier={HEADING_SCALE}
          numberOfLines={1}
          style={[styles.title, { color: paper.ink }]}>
          {title}
        </Text>
      </Glides>
      {wide && more}
      {detail !== undefined && (
        <Text
          maxFontSizeMultiplier={HEADING_SCALE}
          numberOfLines={1}
          style={[styles.text, styles.detail, wide && styles.far, { color: paper.dim }]}>
          {detail}
        </Text>
      )}
      {!wide && more}
    </View>
  );
  return (
    <View style={[styles.section, wide && styles.apart, style]}>
      {onPress ? (
        <Pressable
          ref={chooses}
          accessibilityRole="button"
          accessibilityLabel={[title, detail].filter(Boolean).join(', ')}
          onPress={onPress}
          style={({ pressed }) => pressed && styles.pressed}>
          {heading}
        </Pressable>
      ) : (
        heading
      )}
      {children}
    </View>
  );
}

type RowProps = {
  /** All of the row, read as one. */
  label: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/** A line of a list. It has no box: what it's about stands on the page. */
export function Row({ label, onPress, style, children }: RowProps) {
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={label} style={[styles.row, style]}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, style, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

/** Set by a best that beat every one before. */
export function PR({ children = 'PR' }: { children?: string }) {
  const c = useColors();
  return (
    <View style={[styles.chip, { backgroundColor: c.accentFill }]}>
      <Text allowFontScaling={false} style={[styles.chipText, { color: c.onAccent }]}>
        {children}
      </Text>
    </View>
  );
}

/** How far along something is: a line that's lit up to there, or with `quiet` only drawn. */
export function Meter({ share, quiet = false, style }: { share: number; quiet?: boolean; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const paper = usePaper();
  const part = Math.min(1, Math.max(0, share));
  return (
    <View style={[styles.meter, { backgroundColor: paper.off }, style]}>
      {part > 0 && (
        <View
          style={[
            styles.lit,
            { width: `${part * 100}%` },
            quiet
              ? { backgroundColor: paper.faint }
              : {
                  experimental_backgroundImage: `linear-gradient(90deg, ${c.accent}55, ${c.accentPale})`,
                  boxShadow: paper.dark ? `0 0 10px ${c.accent}8C` : undefined,
                },
          ]}
        />
      )}
    </View>
  );
}

type RoundProps = Omit<ComponentProps<typeof PressScale>, 'children' | 'pressed' | 'scale'> & {
  icon: IconName;
  /** As an iOS symbol that's filled already is, on Android too. */
  filled?: boolean;
  label: string;
  size?: number;
};

/** A quiet round button beside the main one, or on its own. */
export function RoundButton({ icon, filled, label, size = 64, style, ...press }: RoundProps) {
  const paper = usePaper();
  const pressed = useSharedValue(0);
  const lit = useAnimatedStyle(() => ({ opacity: pressed.get() }));
  const round = { width: size, height: size, borderRadius: size / 2 };
  return (
    <PressScale accessibilityLabel={label} scale={0.95} pressed={pressed} {...press} style={[styles.round, round, { backgroundColor: paper.quiet }, press.disabled && styles.cannot, style]}>
      <Animated.View style={[StyleSheet.absoluteFill, round, { backgroundColor: paper.press }, lit]} />
      <Icon {...icon} filled={filled} size={size > 50 ? 24 : 19} weight={size > 50 ? 'medium' : 'semibold'} color={paper.ink} />
    </PressScale>
  );
}

/** A tab's words: what it says, what it says more quietly, and what's more than last time. */
export const words = StyleSheet.create({
  text: { fontSize: 17, lineHeight: 24, letterSpacing: -0.2, fontVariant: ['tabular-nums'] },
  strong: { fontWeight: '600' },
  small: { fontSize: 15, lineHeight: 20, letterSpacing: -0.1, fontVariant: ['tabular-nums'] },
});

const styles = StyleSheet.create({
  section: { marginTop: 46, paddingHorizontal: EDGE },
  apart: { marginTop: APART },
  heading: { flexDirection: 'row', alignItems: 'baseline', gap: 9, marginBottom: 10 },
  over: { marginBottom: 18 },
  shrink: { flexShrink: 1 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.7 },
  text: { fontSize: 17, lineHeight: 24, letterSpacing: -0.2, fontVariant: ['tabular-nums'] },
  detail: { flexShrink: 1 },
  far: { marginLeft: 'auto' },
  more: { marginLeft: -4 },
  beside: { marginLeft: -3 },
  row: { minHeight: 56, paddingVertical: 9 },
  pressed: { opacity: 0.55 },
  chip: { alignSelf: 'center', height: 17, paddingHorizontal: 5, borderRadius: 5, borderCurve: 'continuous', justifyContent: 'center' },
  chipText: { fontSize: 11, lineHeight: 14, fontWeight: '800', letterSpacing: 0.3 },
  meter: { height: 3, borderRadius: 1.5 },
  lit: { height: 3, borderRadius: 1.5 },
  cannot: { opacity: 0.35 },
  round: { alignItems: 'center', justifyContent: 'center' },
});
