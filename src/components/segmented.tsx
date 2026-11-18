import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { radius, useColors } from '@/constants/theme';

/** The system's segmented-control greys. */
const TRACK = { light: 'rgba(118, 118, 128, 0.12)', dark: 'rgba(118, 118, 128, 0.24)' };
const CHOSEN_DARK = '#636366';
const HEIGHT = 36;
const PAD = 2;
/** What a segment takes of a touch above and below what's drawn, to be 44pt high. */
const REACH = (44 - HEIGHT) / 2;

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
    <View accessibilityRole="radiogroup" style={styles.group}>
      <View style={[styles.track, { backgroundColor: dark ? TRACK.dark : TRACK.light }]} />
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
            style={styles.target}>
            <View style={styles.segment}>
              {/* Its own layer, faded: a background that changes colour on Android comes back with square corners. */}
              <View
                style={[
                  StyleSheet.absoluteFill,
                  styles.chosen,
                  {
                    backgroundColor: dark ? CHOSEN_DARK : c.surface,
                    boxShadow: dark ? undefined : '0 1px 3px rgba(0, 0, 0, 0.12)',
                    opacity: chosen ? 1 : 0,
                    transitionProperty: 'opacity',
                    transitionDuration: 150,
                  },
                ]}
              />
              <Text style={[styles.title, { color: c.text, fontWeight: chosen ? '600' : '500' }]} numberOfLines={1}>
                {option.title}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // The targets are taller than the track drawn behind them: the margin gives that back, so the
  // control takes the room the track does.
  group: { flexDirection: 'row', paddingHorizontal: PAD, gap: PAD, marginVertical: PAD - REACH },
  track: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: REACH - PAD,
    bottom: REACH - PAD,
    borderRadius: radius.input,
    borderCurve: 'continuous',
  },
  // At least this tall, and taller with large text, so a big title isn't cut off.
  target: { flex: 1, paddingVertical: REACH, justifyContent: 'center' },
  segment: { minHeight: HEIGHT, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  chosen: { borderRadius: radius.input, borderCurve: 'continuous' },
  title: { fontSize: 15 },
});
