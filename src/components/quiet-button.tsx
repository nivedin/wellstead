import { StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { useSlip } from '@/lib/use-slip';

import { GO } from './one/controls';
import { usePaper } from './one/paper';
import { PressScale } from './press-scale';

/** The second thing to do, under or before `GoButton`: as large, without its light. */
export function QuietButton({
  title,
  onPress,
  style,
}: {
  title: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const paper = usePaper();
  const press = useSlip(onPress);
  return (
    <PressScale scale={0.975} onPress={press} style={[styles.button, { backgroundColor: paper.quiet }, style]}>
      <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.title, { color: paper.ink }]}>
        {title}
      </Text>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  button: {
    height: GO,
    borderRadius: GO / 2,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  title: { fontSize: 19, fontWeight: '600', letterSpacing: -0.3 },
});
