import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AccentPicker } from '@/components/accent-picker';
import { usePaper } from '@/components/one/paper';
import { accents, type AccentId } from '@/constants/accents';
import { fadeIn, fadeOut } from '@/lib/motion';
import { colorsOf, type Page } from '@/lib/onboarding/layout';

/** The colours and what the one chosen is called. The logo's in it. */
export function Color({ page, value, onChange }: { page: Page; value: AccentId; onChange: (id: AccentId) => void }) {
  const paper = usePaper();
  const { side, wide } = page;
  const { hue, cell, gap, top } = colorsOf(page);
  return (
    <>
      <View pointerEvents="none" style={[styles.hue, { top: hue.top, left: side - 1, right: side, height: hue.line }]}>
        <Animated.Text
          key={value}
          entering={fadeIn(200)}
          exiting={fadeOut(120)}
          allowFontScaling={false}
          numberOfLines={1}
          style={[styles.name, { fontSize: hue.size, lineHeight: hue.line, letterSpacing: -0.045 * hue.size, color: paper.ink }]}>
          {accents[value].name}
        </Animated.Text>
      </View>
      <View style={[styles.colors, { top, left: side - 11, width: wide + 22 }]}>
        <AccentPicker value={value} onChange={onChange} size={Math.round(cell * 0.74)} row={cell} gap={gap} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  hue: { position: 'absolute' },
  name: { position: 'absolute', left: 0, right: 0, fontWeight: '700' },
  colors: { position: 'absolute' },
});
