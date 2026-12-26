import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, useColorScheme, useWindowDimensions, View } from 'react-native';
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
import { hex, radius, spacing, useColors } from '@/constants/theme';
import { useWindowInsets } from '@/lib/window-insets';

const spring = { damping: 30, stiffness: 320, mass: 0.9, overshootClamping: true };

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
  /** For content with its own vertical drags, such as wheels: no swipe to close and no scrolling. */
  fixed?: boolean;
  /** Stays in view below the content when the content scrolls. */
  footer?: ReactNode;
  /** A page's own surface in place of the app's: its colour, as hex, how round its corners are, and the handle on it. */
  surface?: { color: string; radius: number; handle?: string };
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
  surface,
  children,
}: SheetProps) {
  const c = useColors();
  const plain = hex[useColorScheme() === 'dark' ? 'dark' : 'light'].sheet;
  const sheet = surface?.color ?? plain;
  const insets = useWindowInsets();
  const { height: screenHeight } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);

  const panelHeight = useSharedValue(screenHeight);
  const translateY = useSharedValue(screenHeight);
  const atTop = useSharedValue(true);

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
    if (visible) {
      translateY.set(withSpring(0, spring));
      return;
    }
    translateY.set(
      withTiming(panelHeight.get(), { duration: 200, easing: Easing.in(Easing.quad) }, (finished) => {
        if (finished) scheduleOnRN(finish);
      }),
    );
  }, [visible, mounted, translateY, panelHeight]);

  // A list too long for the sheet takes every drag on it. At its top there's nothing more to scroll, so the sheet
  // follows the finger too.
  const scroll = useNativeGesture();
  const pan = usePanGesture({
    activeOffsetY: 8,
    failOffsetX: [-24, 24],
    enabled: fixed ? false : atTop,
    simultaneousWith: scroll,
    onUpdate: (e) => {
      'worklet';
      translateY.set(Math.max(0, e.translationY));
    },
    onDeactivate: (e) => {
      'worklet';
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
  const foot = insets.bottom + spacing.sm;
  const scrollsUnder = !fixed && !footer;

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
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
          <Pressable style={styles.fill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        </Animated.View>
        <GestureDetector gesture={pan}>
          <Animated.View
            // VoiceOver's scrub, two fingers in a Z, does what Android back does.
            onAccessibilityEscape={onBack ?? onClose}
            onLayout={(e) => {
              panelHeight.set(e.nativeEvent.layout.height);
            }}
            style={[
              styles.panel,
              {
                backgroundColor: surface?.color ?? c.sheet,
                paddingBottom: scrollsUnder ? 0 : foot,
                maxHeight: screenHeight * 0.7 + insets.bottom,
              },
              surface && { borderTopLeftRadius: surface.radius, borderTopRightRadius: surface.radius },
              panelStyle,
            ]}>
            {!fixed && <View style={[styles.grabber, { backgroundColor: surface?.handle ?? c.textSecondary }]} />}
            {heading}
            {title !== undefined && (
              <View style={styles.header}>
                {onBack && (
                  <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
                    <Icon ios="chevron.left" android="chevron_left" size={20} color={c.accent} />
                  </Pressable>
                )}
                <Text style={[styles.title, { color: c.text }]} numberOfLines={3} accessibilityRole="header">
                  {title}
                </Text>
              </View>
            )}
            {message !== undefined && <Text style={[styles.message, { color: c.textSecondary }]}>{message}</Text>}
            {fixed ? (
              <View style={styles.content}>{children}</View>
            ) : (
              <GestureDetector gesture={scroll}>
                <Animated.ScrollView
                  onScroll={onScroll}
                  scrollEventThrottle={16}
                  bounces={false}
                  overScrollMode="never"
                  contentContainerStyle={[styles.content, scrollsUnder && { paddingBottom: spacing.md + foot }]}>
                  {children}
                </Animated.ScrollView>
              </GestureDetector>
            )}
            {footer && (
              <View>
                {/* A long list fades out behind what's pinned under it, and isn't cut off by it. */}
                <View
                  pointerEvents="none"
                  style={[styles.shade, { experimental_backgroundImage: `linear-gradient(${sheet}00, ${sheet})` }]}
                />
                {footer}
              </View>
            )}
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** A rounded block of rows inside a sheet. */
export function SheetGroup({ children }: { children: ReactNode }) {
  const c = useColors();
  return <View style={[styles.group, { backgroundColor: c.sheetGroup }]}>{children}</View>;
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
  separator?: boolean;
  /** Without one, the row only shows information. */
  onPress?: () => void;
};

export function SheetRow({ title, detail, value, icon, destructive, selected, nested, separator, onPress }: SheetRowProps) {
  const c = useColors();
  const color = destructive ? c.destructive : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.separator }]}>
      {icon && <Icon ios={icon.ios} android={icon.android} size={20} color={color} />}
      <View
        style={[
          styles.rowBody,
          separator && { borderTopColor: c.separator, borderTopWidth: StyleSheet.hairlineWidth },
        ]}>
        {detail === undefined ? (
          <Text style={[styles.rowTitle, { color }]} numberOfLines={1}>
            {title}
          </Text>
        ) : (
          <View style={styles.rowText}>
            <Text style={[styles.rowName, { color }]} numberOfLines={1}>
              {title}
            </Text>
            <Text style={[styles.rowDetail, { color: c.textSecondary }]} numberOfLines={1}>
              {detail}
            </Text>
          </View>
        )}
        {value !== undefined && (
          <Text style={[styles.rowValue, { color: c.textSecondary }]} numberOfLines={1}>
            {value}
          </Text>
        )}
        {selected && <Icon ios="checkmark" android="check" size={18} color={c.accent} />}
        {nested && <Icon ios="chevron.right" android="chevron_right" size={16} color={c.textSecondary} />}
      </View>
    </Pressable>
  );
}

/**
 * How long a sheet's buttons ignore presses once it opens. A confirmation's action often lands where
 * the row that opened it was, and without this a double tap, or a touch in a pocket, confirms by itself.
 */
const SETTLE_MS = 600;

/** A full-width text button for confirmations: red for destructive, the accent otherwise. */
export function SheetButton({
  title,
  onPress,
  tone,
}: {
  title: string;
  onPress: () => void;
  tone: 'destructive' | 'accent' | 'cancel';
}) {
  const c = useColors();
  const color = { destructive: c.destructive, accent: c.accent, cancel: c.text }[tone];
  // A sheet mounts its content as it opens.
  const shownAt = useRef(Infinity);
  useEffect(() => {
    shownAt.current = Date.now();
  }, []);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        if (Date.now() - shownAt.current >= SETTLE_MS) onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        tone !== 'cancel' && { backgroundColor: c.sheetGroup },
        { opacity: pressed ? 0.6 : 1 },
      ]}>
      <Text style={[styles.buttonTitle, { color }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { backgroundColor: 'rgba(0, 0, 0, 0.4)' },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderCurve: 'continuous',
  },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, opacity: 0.3, marginTop: spacing.sm },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md + spacing.xs,
    paddingTop: spacing.md,
  },
  title: { flex: 1, fontSize: 17, fontWeight: '600' },
  message: { fontSize: 15, lineHeight: 20, paddingHorizontal: spacing.md + spacing.xs, paddingTop: spacing.xs },
  content: { padding: spacing.md, gap: spacing.md },
  // As tall as the content's own padding, so it never lies over the last row of a list that fits.
  shade: { position: 'absolute', left: 0, right: 0, top: -spacing.md, height: spacing.md },
  group: { borderRadius: radius.group, borderCurve: 'continuous', overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingLeft: spacing.md },
  rowBody: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 52,
    paddingRight: spacing.md,
  },
  rowTitle: { flex: 1, fontSize: 17 },
  rowText: { flex: 1, gap: 2, paddingVertical: 10 },
  rowName: { fontSize: 17 },
  rowDetail: { fontSize: 15, fontVariant: ['tabular-nums'] },
  rowValue: { flexShrink: 1, maxWidth: '55%', fontSize: 17, fontVariant: ['tabular-nums'] },
  button: {
    height: 52,
    borderRadius: radius.group,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonTitle: { fontSize: 17, fontWeight: '600' },
});
