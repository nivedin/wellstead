import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { useRepeat } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';

type Props = {
  size: number;
  more?: boolean;
  /** What it does, said aloud: "Less water". */
  label: string;
  onStep: () => void;
};

/** − or +, over and over while it's held. */
export function Round({ size, more = false, label, onStep }: Props) {
  const paper = usePaper();
  const pressed = useSharedValue(0);
  const lit = useAnimatedStyle(() => ({ opacity: pressed.get() }));
  const round = { borderRadius: size / 2 };
  return (
    <PressScale
      accessibilityLabel={label}
      scale={0.94}
      pressed={pressed}
      {...useRepeat(onStep)}
      style={[styles.round, round, { width: size, height: size, backgroundColor: paper.quiet }]}>
      <Animated.View style={[StyleSheet.absoluteFill, round, { backgroundColor: paper.press }, lit]} />
      <Icon ios={more ? 'plus' : 'minus'} android={more ? 'add' : 'remove'} size={22} weight="medium" color={paper.ink} />
    </PressScale>
  );
}

const styles = StyleSheet.create({ round: { alignItems: 'center', justifyContent: 'center' } });
