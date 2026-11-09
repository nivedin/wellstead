import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { radius, useColors } from '@/constants/theme';

/** The system's segmented-control greys. */
const TRACK = { light: 'rgba(118, 118, 128, 0.12)', dark: 'rgba(118, 118, 128, 0.24)' };
const CHOSEN_DARK = '#636366';

/** One choice from a few, side by side, the chosen one filled. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; title: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const c = useColors();
  const dark = useColorScheme() === 'dark';
  return (
    <View accessibilityRole="radiogroup" style={[styles.track, { backgroundColor: dark ? TRACK.dark : TRACK.light }]}>
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: chosen }}
            onPress={() => {
              if (chosen) return;
              Haptics.selectionAsync();
              onChange(option.value);
            }}
            style={[
              styles.segment,
              {
                backgroundColor: chosen ? (dark ? CHOSEN_DARK : c.surface) : 'transparent',
                boxShadow: chosen && !dark ? '0 1px 3px rgba(0, 0, 0, 0.12)' : undefined,
                transitionProperty: 'backgroundColor',
                transitionDuration: 150,
              },
            ]}>
            <Text style={[styles.title, { color: c.text, fontWeight: chosen ? '600' : '500' }]} numberOfLines={1}>
              {option.title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: radius.input + 2, borderCurve: 'continuous', padding: 2, gap: 2 },
  segment: {
    flex: 1,
    height: 36,
    borderRadius: radius.input,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  title: { fontSize: 15 },
});
