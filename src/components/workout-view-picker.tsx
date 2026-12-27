import * as Haptics from 'expo-haptics';
import { Image, type ImageSource } from 'expo-image';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { spacing, useColors } from '@/constants/theme';
import type { Settings } from '@/db/settings';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';

type WorkoutView = Settings['workout_view'];

const views: { id: WorkoutView; title: string; dark: ImageSource; light: ImageSource }[] = [
  {
    id: 'table',
    title: 'Table',
    dark: require('@/assets/one/view/table-dark.webp'),
    light: require('@/assets/one/view/table-light.webp'),
  },
  {
    id: 'one',
    title: 'One at a Time',
    dark: require('@/assets/one/view/one-dark.webp'),
    light: require('@/assets/one/view/one-light.webp'),
  },
];

const WIDTH = 104;
const HEIGHT = 225;
const ROUND = 17;

/** The two ways to log a workout, each as a small phone showing it. */
export function WorkoutViewPicker({ value, onChange }: { value: WorkoutView; onChange: (view: WorkoutView) => void }) {
  const c = useColors();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Workout View" style={styles.views}>
      {views.map(({ id, title, ...pictures }) => {
        const selected = id === value;
        return (
          <PressScale
            key={id}
            accessibilityRole="radio"
            accessibilityLabel={title}
            accessibilityState={{ checked: selected }}
            onPress={() => {
              if (selected) return;
              Haptics.selectionAsync();
              onChange(id);
            }}
            style={styles.view}>
            <View>
              <Image source={pictures[scheme]} style={styles.phone} />
              <View style={[styles.edge, { borderColor: c.separator }]} />
              {selected && (
                <Animated.View
                  entering={fadeIn(200)}
                  exiting={fadeOut(200)}
                  style={[styles.ring, { borderColor: c.accent }]}
                />
              )}
            </View>
            <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.title, { color: c.text }]}>
              {title}
            </Text>
            <View style={[styles.check, { borderColor: c.textSecondary }]}>
              {selected && (
                <Animated.View
                  entering={fadeIn(150)}
                  exiting={fadeOut(100)}
                  style={[styles.checked, { backgroundColor: c.accentFill }]}>
                  <Icon ios="checkmark" android="check" size={13} weight="bold" color={c.onAccent} />
                </Animated.View>
              )}
            </View>
          </PressScale>
        );
      })}
    </View>
  );
}

const CHECK = 24;

const styles = StyleSheet.create({
  views: { flexDirection: 'row', paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  view: { flex: 1, alignItems: 'center', gap: 9, paddingTop: spacing.xs },
  phone: { width: WIDTH, height: HEIGHT, borderRadius: ROUND, borderCurve: 'continuous' },
  edge: { ...StyleSheet.absoluteFill, margin: -1, borderWidth: 1, borderRadius: ROUND + 1, borderCurve: 'continuous' },
  ring: {
    ...StyleSheet.absoluteFill,
    margin: -2.5,
    borderWidth: 2.5,
    borderRadius: ROUND + 2.5,
    borderCurve: 'continuous',
  },
  title: { fontSize: 15, textAlign: 'center' },
  check: { width: CHECK, height: CHECK, borderRadius: CHECK / 2, borderWidth: 1.5 },
  checked: {
    ...StyleSheet.absoluteFill,
    margin: -1.5,
    borderRadius: CHECK / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
