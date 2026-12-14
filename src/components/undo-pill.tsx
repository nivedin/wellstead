import * as Haptics from 'expo-haptics';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { radius, spacing, useColors } from '@/constants/theme';
import { fadeIn, fadeOut } from '@/lib/motion';
import { useUndo } from '@/lib/undo';

/**
 * Floats over the page for a few seconds after something is swiped away, and puts it back. It takes
 * the page's colours the other way round, so it reads as lying over the rows and buttons under it.
 * `bottom` is how far up it sits, clear of whatever bar the screen has down there. Each screen
 * that can delete this way renders its own, as a modal covers anything drawn outside it.
 */
export function UndoPill({ bottom }: { bottom: number }) {
  const c = useColors();
  const offer = useUndo();
  if (!offer) return null;

  return (
    <Animated.View
      entering={fadeIn(180)}
      exiting={fadeOut(140)}
      pointerEvents="box-none"
      style={[styles.wrap, { bottom }]}>
      <PressScale
        accessibilityLabel={offer.label ? `${offer.label}, Undo` : 'Undo'}
        accessibilityLiveRegion="polite"
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          offer.undo();
        }}
        style={[styles.pill, { backgroundColor: c.text, boxShadow: `0 4px 16px rgba(0, 0, 0, 0.18)` }]}>
        {offer.label && (
          <>
            <Text style={[styles.title, styles.label, { color: c.background }]}>{offer.label}</Text>
            <View style={[styles.divider, { backgroundColor: c.background }]} />
          </>
        )}
        <Icon ios="arrow.uturn.backward" android="undo" size={18} color={c.background} />
        <Text style={[styles.title, { color: c.background }]}>Undo</Text>
      </PressScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pill: {
    minHeight: 44,
    paddingHorizontal: spacing.md + spacing.xs,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  title: { fontSize: 17, fontWeight: '600' },
  label: { fontVariant: ['tabular-nums'] },
  divider: { width: StyleSheet.hairlineWidth * 2, height: 20, opacity: 0.25, marginHorizontal: spacing.xs },
});
