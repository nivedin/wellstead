import * as Haptics from 'expo-haptics';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { accents, brightOf, type AccentId } from '@/constants/accents';
import { recolored } from '@/lib/one/recolor';
import { fadeIn, fadeOut } from '@/lib/motion';

const ids = Object.keys(accents) as AccentId[];

/** A swatch, lit from its top left as the year's days are. */
const swatch = (id: AccentId, dark: boolean) =>
  `radial-gradient(circle at 34% 28%, ${recolored(dark ? '#FFB3C3' : '#F7A3B7', id, 1)}, ${brightOf(id)} 34%, ${accents[id].gradient.left} 88%)`;

type Props = {
  value: AccentId;
  onChange: (id: AccentId) => void;
  /** How large a colour is, how tall a row, and what's between two. */
  size?: number;
  row?: number;
  gap?: number;
};

/** Every accent, six to a row. */
export function AccentPicker({ value, onChange, size = 34, row = 50, gap = 0 }: Props) {
  const paper = usePaper();
  const round = (width: number) => ({ width, height: width, borderRadius: width / 2 });
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Accent Color" style={[styles.swatches, { rowGap: gap }]}>
      {ids.map((id) => {
        const selected = id === value;
        return (
          <PressScale
            key={id}
            scale={0.92}
            accessibilityRole="radio"
            accessibilityLabel={accents[id].name}
            accessibilityState={{ checked: selected }}
            onPress={() => {
              if (selected) return;
              Haptics.selectionAsync();
              onChange(id);
            }}
            style={[styles.cell, { height: row }]}>
            <View style={[round(size), { experimental_backgroundImage: swatch(id, paper.dark) }]} />
            {selected && (
              <Animated.View entering={fadeIn(200)} exiting={fadeOut(200)} style={[styles.ring, round(size + RING), { borderColor: paper.ink }]} />
            )}
          </PressScale>
        );
      })}
    </View>
  );
}

/** How much larger the ring round the one chosen is. */
const RING = 11;

const styles = StyleSheet.create({
  swatches: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 6}%`, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 2.5 },
});
