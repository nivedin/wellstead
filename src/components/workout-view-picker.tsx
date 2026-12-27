import * as Haptics from 'expo-haptics';
import { Image, type ImageSource } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { words } from '@/components/tabs/parts';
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
  const paper = usePaper();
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
              <Image source={pictures[paper.dark ? 'dark' : 'light']} style={styles.phone} />
              <View style={[styles.edge, { borderColor: paper.off }]} />
              {selected && (
                <Animated.View
                  entering={fadeIn(200)}
                  exiting={fadeOut(200)}
                  style={[styles.ring, { borderColor: paper.ink }]}
                />
              )}
            </View>
            <Text
              maxFontSizeMultiplier={MAX_TEXT_SCALE}
              style={[words.text, selected && words.strong, styles.title, { color: selected ? paper.ink : paper.dim }]}>
              {title}
            </Text>
          </PressScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  views: { flexDirection: 'row', paddingTop: 4 },
  view: { flex: 1, alignItems: 'center', gap: 12 },
  phone: { width: WIDTH, height: HEIGHT, borderRadius: ROUND, borderCurve: 'continuous' },
  edge: { ...StyleSheet.absoluteFill, margin: -1, borderWidth: 1, borderRadius: ROUND + 1, borderCurve: 'continuous' },
  ring: {
    ...StyleSheet.absoluteFill,
    margin: -2.5,
    borderWidth: 2.5,
    borderRadius: ROUND + 2.5,
    borderCurve: 'continuous',
  },
  title: { textAlign: 'center' },
});
