import * as Haptics from 'expo-haptics';
import { StyleSheet, useColorScheme, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { accents, type AccentId } from '@/constants/accents';
import { useColors } from '@/constants/theme';
import { fadeIn } from '@/lib/motion';

const ids = Object.keys(accents) as AccentId[];

/** One swatch per accent, in a row as wide as the page's words. */
export function AccentPicker({ value, onChange }: { value: AccentId; onChange: (id: AccentId) => void }) {
  const c = useColors();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';

  return (
    <View accessibilityRole="radiogroup" style={styles.row}>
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
            style={styles.cell}>
            <View style={[styles.swatch, { backgroundColor: accents[id][scheme] }]}>
              {selected && (
                <Animated.View entering={fadeIn(150)}>
                  <Icon ios="checkmark" android="check" size={17} weight="bold" color={c.onPageAccent} />
                </Animated.View>
              )}
            </View>
          </PressScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // The first and the last stand at the page's edges, though each can be touched past them.
  row: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: -4 },
  cell: { flex: 1, maxWidth: 42, height: 46, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
