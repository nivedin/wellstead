import { useEffect } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/icon';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';

import { usePaper } from './paper';

export type Choice = { title: string; icon: IconName; onPress: () => void };

type Props = {
  /** In groups, with a line between them. */
  groups: Choice[][];
  /** Where its top right corner is, from the top and the right. */
  top: number;
  onClose: () => void;
};

/** What else can be done, let down from the ••• it was opened with. A tap anywhere else, or back, closes it. */
export function Popover({ groups, top, onClose }: Props) {
  const paper = usePaper();
  const still = useReducedMotion();
  const open = useSharedValue(0);
  useEffect(() => {
    open.set(withTiming(1, { duration: 240, easing: Easing.bezier(0.32, 0.72, 0, 1) }));
  }, [open]);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: still ? 1 : 0.88 + 0.12 * open.get() }] }));

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <Animated.View entering={fadeIn(140)} exiting={fadeOut(120)} style={[styles.place, { top }]}>
        <Animated.View
          accessibilityRole="menu"
          style={[styles.menu, { backgroundColor: paper.menu, boxShadow: paper.menuShadow }, grow]}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
            {groups
              .filter((group) => group.length > 0)
              .map((group, i) => (
                <View key={i}>
                  {i > 0 && <View style={[styles.line, { backgroundColor: paper.line }]} />}
                  {group.map(({ title, icon, onPress }) => (
                    <Pressable
                      key={title}
                      accessibilityRole="menuitem"
                      onPress={() => {
                        onClose();
                        onPress();
                      }}
                      style={({ pressed }) => [styles.row, pressed && { backgroundColor: paper.press }]}>
                      <Icon {...icon} size={20} color={paper.ink} />
                      <Text
                        numberOfLines={1}
                        maxFontSizeMultiplier={MAX_TEXT_SCALE}
                        style={[styles.title, { color: paper.ink }]}>
                        {title}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ))}
          </ScrollView>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', right: 12, bottom: 24, width: 252 },
  menu: { borderRadius: 28, borderCurve: 'continuous', transformOrigin: '232px 0px', flexShrink: 1 },
  list: { padding: 8 },
  line: { height: StyleSheet.hairlineWidth * 2, marginHorizontal: 12, marginVertical: 6 },
  row: {
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },
  title: { flex: 1, fontSize: 17 },
});
