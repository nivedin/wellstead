import * as Haptics from 'expo-haptics';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeOut, riseIn } from '@/lib/motion';
import { useUndo } from '@/lib/undo';

/** For a few seconds after something is swiped away: what that was, and what puts it back. A sheet covers what's outside it, so it has its own. */
export function Undo() {
  const paper = usePaper();
  const still = useReducedMotion();
  const offer = useUndo();
  if (!offer) return null;
  return (
    <Animated.View entering={riseIn(8, still).duration(220)} exiting={fadeOut(140)}>
      <PressScale
        accessibilityLabel={offer.label ? `${offer.label}, Undo` : 'Undo'}
        accessibilityLiveRegion="polite"
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          offer.undo();
        }}
        style={[pill.shape, { backgroundColor: paper.hush }]}>
        {offer.label && (
          <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[pill.what, { color: paper.dim }]}>
            {offer.label}
          </Text>
        )}
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[pill.title, { color: paper.ink }]}>
          Undo
        </Text>
      </PressScale>
    </Animated.View>
  );
}

/** The same in the middle, so far up. */
export const UndoAt = ({ bottom }: { bottom: number }) => (
  <View pointerEvents="box-none" style={[pill.wrap, { bottom }]}>
    <Undo />
  </View>
);

/** What comes over a page for a moment, on its own. */
export const pill = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  shape: {
    height: 44,
    paddingHorizontal: 20,
    borderRadius: 22,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  what: { flexShrink: 1, fontSize: 16, letterSpacing: -0.16, fontVariant: ['tabular-nums'] },
  title: { fontSize: 17, fontWeight: '600', letterSpacing: -0.17 },
});
