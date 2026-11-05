import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, useColorScheme, View } from 'react-native';

import { Icon } from '@/components/icon';
import { accents, type AccentId } from '@/constants/accents';
import { spacing, useColors } from '@/constants/theme';

const ids = Object.keys(accents) as AccentId[];

/** One swatch per accent, in a row. */
export function AccentPicker({ value, onChange }: { value: AccentId; onChange: (id: AccentId) => void }) {
  const c = useColors();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';

  return (
    <View accessibilityRole="radiogroup" style={styles.row}>
      {ids.map((id) => {
        const selected = id === value;
        return (
          <Pressable
            key={id}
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
              {selected && <Icon ios="checkmark" android="check" size={16} color={scheme === 'dark' ? '#000000' : c.onAccent} />}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  cell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
