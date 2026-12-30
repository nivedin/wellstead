import { StyleSheet, View } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import type { Page } from '@/lib/onboarding/layout';

const fills = cubicBezier(0.2, 0, 0, 1);
const fade = (shown: boolean) => ({ opacity: shown ? 1 : 0, transitionProperty: 'opacity', transitionDuration: 300 }) as const;

type Props = {
  page: Page;
  /** How many questions there are, and which one they're on: -1 off them, where there's only the way back. */
  count: number;
  at: number;
  /** There's a way back, and it's free. */
  back: boolean;
  onBack: () => void;
};

/** The way back, and a bar for each question, filled as far as this one. */
export function Head({ page, count, at, back, onBack }: Props) {
  const paper = usePaper();
  const still = useReducedMotion();
  return (
    <>
      <Animated.View
        pointerEvents={back ? 'auto' : 'none'}
        accessibilityElementsHidden={!back}
        importantForAccessibility={back ? 'auto' : 'no-hide-descendants'}
        style={[styles.back, { top: page.back, left: page.side - 14 }, fade(back)]}>
        <PressScale accessibilityLabel="Back" scale={0.9} hitSlop={4} onPress={onBack} style={styles.touch}>
          <Icon ios="chevron.left" android="arrow_back" size={24} weight="semibold" color={paper.ink} />
        </PressScale>
      </Animated.View>
      <Animated.View
        accessible={at >= 0}
        accessibilityRole="progressbar"
        accessibilityLabel="Questions"
        accessibilityValue={{ min: 1, max: count, now: at + 1 }}
        pointerEvents="none"
        style={[styles.bars, { top: page.bars, left: page.side + 36, right: page.side + 28 }, fade(at >= 0)]}>
        {Array.from({ length: count }, (_, i) => (
          <View key={i} style={[styles.bar, { backgroundColor: 'rgba(255, 255, 255, 0.2)' }]}>
            <Animated.View
              style={[
                styles.fill,
                { backgroundColor: paper.ink, transform: [{ scaleX: i <= at ? 1 : 0 }] },
                { transitionProperty: 'transform', transitionDuration: still ? 0 : 500, transitionTimingFunction: fills },
              ]}
            />
          </View>
        ))}
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  back: { position: 'absolute' },
  touch: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  bars: { position: 'absolute', height: 3, flexDirection: 'row', gap: 5 },
  bar: { flex: 1, height: 3, borderRadius: 2, overflow: 'hidden' },
  fill: { ...StyleSheet.absoluteFill, borderRadius: 2, transformOrigin: 'left' },
});
