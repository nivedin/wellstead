import * as Haptics from 'expo-haptics';
import { StyleSheet, useColorScheme, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { accents, type AccentId } from '@/constants/accents';
import { radius, spacing, useColors } from '@/constants/theme';
import { fadeIn } from '@/lib/motion';

const ids = Object.keys(accents) as AccentId[];

/** One swatch per accent, in a row. The cells share its width with no gaps, so each target is 44pt high and as wide as its share. */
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
                  <Icon ios="checkmark" android="check" size={16} color={scheme === 'dark' ? '#000000' : c.onAccent} />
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
  row: { flexDirection: 'row', paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  cell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
