import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, useNativeGesture, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon, type IconName } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { useColors } from '@/constants/theme';
import { useSheetUp } from '@/lib/uncovered';
import { useWindowInsets } from '@/lib/window-insets';

const spring = { damping: 30, stiffness: 320, mass: 0.9, overshootClamping: true };
/** How far what's on a sheet stands from its sides, and how far its words follow the phone's text size: twice as large, and still a sheet. */
const EDGE = 20;
export const SHEET_SCALE = 2;
const HEADING_SCALE = 1.4;

type SheetProps = {
  visible: boolean;
  /** Called when the user dismisses the sheet; set `visible` to false in response. */
  onClose: () => void;
  /** Called once the closing animation has finished. */
  onClosed?: () => void;
  title?: string;
  /** A page's own heading in place of the title. */
  heading?: ReactNode;
  /** A line under the title. */
  message?: string;
  /** Shows a back chevron before the title, for nested lists. */
  onBack?: () => void;
  /** For content with its own vertical drags, such as wheels: it's swiped closed by its top alone, and doesn't scroll. */
  fixed?: boolean;
  /** Stays in view below the content when the content scrolls. */
  footer?: ReactNode;
  children: ReactNode;
};

/**
 * A bottom sheet used for every menu, picker and confirmation.
 * Closes on swipe down, tapping outside, Android back, or VoiceOver's escape.
 */
export function Sheet({
  visible,
  onClose,
  onClosed,
  title,
  heading,
  message,
  onBack,
  fixed,
  footer,
  children,
}: SheetProps) {
  const paper = usePaper();
  const insets = useWindowInsets();
  const { height: screenHeight } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  useSheetUp(mounted);

  const panelHeight = useSharedValue(screenHeight);
  const translateY = useSharedValue(screenHeight);
  const atTop = useSharedValue(true);
  /** On its way out. A finger that caught it then would leave it standing open, with nothing left to close it by. */
  const closing = useSharedValue(false);

  // On iOS the modal is hidden, not dropped, and says when it has gone: a picker or screen opened before then would
  // sit on it and leave with it.
  const [leaving, setLeaving] = useState(false);
  const closed = () => {
    setLeaving(false);
    setMounted(false);
    onClosed?.();
  };
  // An effect event, so a parent re-rendering mid-animation never restarts it.
  const finish = useEffectEvent(() => {
    if (process.env.EXPO_OS === 'ios') {
      setLeaving(true);
      return;
    }
    setMounted(false);
    // Two frames on, once the modal's views are gone: an app started next (the photo picker) walks this window's
    // views from another thread, and a view half removed breaks it.
    requestAnimationFrame(() => requestAnimationFrame(() => onClosed?.()));
  });

  useEffect(() => {
    if (!mounted) return;
    closing.set(!visible);
    if (visible) {
      translateY.set(withSpring(0, spring));
      return;
    }
    translateY.set(
      withTiming(panelHeight.get(), { duration: 200, easing: Easing.in(Easing.quad) }, (finished) => {
        if (finished) scheduleOnRN(finish);
      }),
    );
  }, [visible, mounted, closing, translateY, panelHeight]);

  // A list too long for the sheet takes every drag on it. At its top there's nothing more to scroll, so the sheet
  // follows the finger too.
  const scroll = useNativeGesture();
  const pan = usePanGesture({
    activeOffsetY: 8,
    failOffsetX: [-24, 24],
    enabled: fixed ? true : atTop,
    simultaneousWith: scroll,
    onUpdate: (e) => {
      'worklet';
      if (!closing.get()) translateY.set(Math.max(0, e.translationY));
    },
    onDeactivate: (e) => {
      'worklet';
      if (closing.get()) return;
      if (e.translationY > panelHeight.get() * 0.3 || e.velocityY > 900) scheduleOnRN(onClose);
      else translateY.set(withSpring(0, spring));
    },
  });

  const onScroll = useAnimatedScrollHandler((e) => {
    atTop.set(e.contentOffset.y <= 0);
  });

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateY.get(), [0, panelHeight.get()], [1, 0], 'clamp'),
  }));
  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.get() }] }));

  if (!mounted) return null;

  // Clear of the home indicator. A list with nothing pinned under it runs on beneath it to the screen's edge.
  const foot = Math.max(insets.bottom + 6, EDGE);
  const scrollsUnder = !fixed && !footer;

  const top = (
    <View>
      <View style={[styles.grabber, { backgroundColor: paper.off }]} />
      {heading}
      {title !== undefined && (
        <View style={styles.header}>
          {onBack && (
            <Pressable onPress={onBack} hitSlop={14} accessibilityRole="button" accessibilityLabel="Back" style={({ pressed }) => pressed && styles.pressed}>
              <Icon ios="chevron.left" android="chevron_left" size={22} weight="semibold" color={paper.ink} />
            </Pressable>
          )}
          <Text
            accessibilityRole="header"
            numberOfLines={3}
            maxFontSizeMultiplier={HEADING_SCALE}
            style={[styles.title, { color: paper.ink }]}>
            {title}
          </Text>
        </View>
      )}
      {message !== undefined && (
        <Text maxFontSizeMultiplier={SHEET_SCALE} style={[styles.message, { color: paper.dim }]}>
          {message}
        </Text>
      )}
    </View>
  );
  const panel = (
    <Animated.View
      // VoiceOver's scrub, two fingers in a Z, does what Android back does.
      onAccessibilityEscape={onBack ?? onClose}
      onLayout={(e) => {
        panelHeight.set(e.nativeEvent.layout.height);
      }}
      style={[
        styles.panel,
        { backgroundColor: paper.sheet, paddingBottom: scrollsUnder ? 0 : foot, maxHeight: screenHeight * 0.74 + insets.bottom },
        panelStyle,
      ]}>
      {fixed ? <GestureDetector gesture={pan}>{top}</GestureDetector> : top}
      {!fixed && (
        <View pointerEvents="none" style={styles.hood}>
          {/* Nor is it cut off by what's over it. */}
          <View style={[styles.shade, styles.under, { experimental_backgroundImage: `linear-gradient(${paper.sheet}, ${paper.sheet}00)` }]} />
        </View>
      )}
      {fixed ? (
        <View style={styles.content}>{children}</View>
      ) : (
        <GestureDetector gesture={scroll}>
          <Animated.ScrollView
            onScroll={onScroll}
            scrollEventThrottle={16}
            bounces={false}
            overScrollMode="never"
            contentContainerStyle={[styles.content, scrollsUnder && { paddingBottom: PAD + foot }]}>
            {children}
          </Animated.ScrollView>
        </GestureDetector>
      )}
      {footer && (
        <View>
          {/* A long list fades out behind what's pinned under it, and isn't cut off by it. */}
          <View
            pointerEvents="none"
            style={[styles.shade, { experimental_backgroundImage: `linear-gradient(${paper.sheet}00, ${paper.sheet})` }]}
          />
          {footer}
        </View>
      )}
    </Animated.View>
  );

  return (
    <Modal
      transparent
      visible={!leaving}
      onDismiss={closed}
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      // Android back goes up a level in a nested list before it closes the sheet.
      onRequestClose={onBack ?? onClose}>
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: paper.dark ? DIMMED.dark : DIMMED.light }, backdropStyle]}>
          <Pressable style={styles.fill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        </Animated.View>
        {fixed ? panel : <GestureDetector gesture={pan}>{panel}</GestureDetector>}
      </GestureHandlerRootView>
    </Modal>
  );
}

/** Rows that belong together. What stands apart from them is in another. */
export function SheetGroup({ children }: { children: ReactNode }) {
  return <View>{children}</View>;
}

type SheetRowProps = {
  title: string;
  /** A line under the title. */
  detail?: string;
  value?: string;
  icon?: IconName;
  destructive?: boolean;
  selected?: boolean;
  /** Shows a chevron: the row opens a nested list. */
  nested?: boolean;
  /** Without one, the row only shows information. */
  onPress?: () => void;
};

export function SheetRow({ title, detail, value, icon, destructive, selected, nested, onPress }: SheetRowProps) {
  const paper = usePaper();
  const c = useColors();
  const color = destructive ? c.destructive : paper.ink;
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ selected }}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {icon && <Icon ios={icon.ios} android={icon.android} size={22} color={color} />}
      <View style={styles.rowText}>
        <Text maxFontSizeMultiplier={SHEET_SCALE} style={[styles.rowTitle, selected && styles.chosen, { color }]} numberOfLines={2}>
          {title}
        </Text>
        {detail !== undefined && (
          <Text maxFontSizeMultiplier={SHEET_SCALE} style={[styles.rowDetail, { color: paper.dim }]} numberOfLines={2}>
            {detail}
          </Text>
        )}
      </View>
      {value !== undefined && (
        <Text maxFontSizeMultiplier={SHEET_SCALE} style={[styles.rowValue, { color: paper.dim }]} numberOfLines={1}>
          {value}
        </Text>
      )}
      {selected && <Icon ios="checkmark" android="check" size={19} weight="semibold" color={paper.ink} />}
      {nested && <Icon ios="chevron.right" android="chevron_right" size={16} weight="semibold" color={paper.faint} />}
    </Pressable>
  );
}

/**
 * How long a sheet's buttons ignore presses once it opens. A confirmation's action often lands where
 * the row that opened it was, and without this a double tap, or a touch in a pocket, confirms by itself.
 */
const SETTLE_MS = 600;

/** A sheet's answers: red throws something away, white goes ahead, a quiet one is another way to, and bare words back out. */
export function SheetButton({
  title,
  onPress,
  tone,
}: {
  title: string;
  onPress: () => void;
  tone: 'destructive' | 'accent' | 'quiet' | 'cancel';
}) {
  const paper = usePaper();
  // A sheet mounts its content as it opens.
  const shownAt = useRef(Infinity);
  useEffect(() => {
    shownAt.current = Date.now();
  }, []);
  const press = () => {
    if (Date.now() - shownAt.current >= SETTLE_MS) onPress();
  };
  if (tone === 'cancel') {
    return (
      <Pressable accessibilityRole="button" onPress={press} style={({ pressed }) => [styles.bare, pressed && styles.pressed]}>
        <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.bareTitle, { color: paper.ink }]}>
          {title}
        </Text>
      </Pressable>
    );
  }
  const face = {
    destructive: { backgroundColor: paper.bad },
    accent: { experimental_backgroundImage: paper.go },
    quiet: { backgroundColor: paper.quiet },
  }[tone];
  const color = { destructive: '#FFFFFF', accent: paper.goInk, quiet: paper.ink }[tone];
  return (
    <PressScale scale={0.975} onPress={press} style={[styles.button, face]}>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        maxFontSizeMultiplier={1.3}
        style={[styles.buttonTitle, tone === 'quiet' && styles.quietTitle, { color }]}>
        {title}
      </Text>
    </PressScale>
  );
}

const DIMMED = { dark: 'rgba(0, 0, 0, 0.52)', light: 'rgba(20, 20, 30, 0.26)' };
/** The room over and under what's on a sheet. */
const PAD = 16;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 36,
    borderTopRightRadius: 36,
    borderCurve: 'continuous',
  },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: 10, marginBottom: 6 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: EDGE, paddingTop: 16 },
  title: { flex: 1, fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.7 },
  message: { fontSize: 17, lineHeight: 24, letterSpacing: -0.2, paddingHorizontal: EDGE, paddingTop: 6 },
  content: { paddingHorizontal: EDGE, paddingVertical: PAD, gap: 12 },
  pressed: { opacity: 0.55 },
  // As tall as the content's own padding, so it never lies over the last row of a list that fits.
  shade: { position: 'absolute', left: 0, right: 0, top: -PAD, height: PAD },
  hood: { height: 0, zIndex: 1 },
  under: { top: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 8 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 17, lineHeight: 24, letterSpacing: -0.2 },
  chosen: { fontWeight: '600' },
  rowDetail: { fontSize: 15, lineHeight: 20, letterSpacing: -0.1, fontVariant: ['tabular-nums'] },
  rowValue: { flexShrink: 1, maxWidth: '55%', fontSize: 17, lineHeight: 24, letterSpacing: -0.2, fontVariant: ['tabular-nums'] },
  button: { height: 64, borderRadius: 32, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  buttonTitle: { fontSize: 21, fontWeight: '700', letterSpacing: -0.3 },
  quietTitle: { fontSize: 19, fontWeight: '600' },
  bare: { minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  bareTitle: { fontSize: 17, lineHeight: 24, fontWeight: '600', letterSpacing: -0.2 },
});
