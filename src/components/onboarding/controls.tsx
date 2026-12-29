import { StyleSheet, Text } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';

/** How far a page's words follow the phone's text size: they're large to begin with. */
export const TEXT_SCALE = 1.2;

/** The other thing the page offers, beside its main button. */
export function Other({ title, disabled, onPress }: { title: string; disabled?: boolean; onPress: () => void }) {
  const paper = usePaper();
  return (
    <PressScale disabled={disabled} accessibilityState={{ disabled }} onPress={onPress} style={[styles.other, { backgroundColor: paper.hush }, disabled && styles.cannot]}>
      <Text maxFontSizeMultiplier={TEXT_SCALE} numberOfLines={1} style={[styles.title, { color: paper.ink }]}>
        {title}
      </Text>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  other: {
    minWidth: 116,
    height: 64,
    paddingHorizontal: 22,
    borderRadius: 32,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 19, fontWeight: '600', letterSpacing: -0.28 },
  cannot: { opacity: 0.3 },
});
