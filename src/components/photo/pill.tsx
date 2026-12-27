import * as Haptics from 'expo-haptics';
import { StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';

type Props = { title: string; selected: boolean; style?: StyleProp<ViewStyle>; onPress: () => void };

/** One of two ways to read a line: white when it's the one, as the main button is. */
export function Pill({ title, selected, style, onPress }: Props) {
  const paper = usePaper();
  return (
    <PressScale
      scale={0.95}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      style={[styles.pill, { backgroundColor: paper.quiet }, style]}>
      {selected && (
        <Animated.View
          entering={fadeIn(150)}
          exiting={fadeOut(120)}
          style={[StyleSheet.absoluteFill, { experimental_backgroundImage: paper.go }]}
        />
      )}
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={[styles.title, { color: selected ? paper.goInk : paper.ink }]}>
        {title}
      </Text>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: 48,
    borderRadius: 24,
    borderCurve: 'continuous',
    overflow: 'hidden',
    paddingHorizontal: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
