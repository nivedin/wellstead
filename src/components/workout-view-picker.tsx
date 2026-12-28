import { Canvas, useImage } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Tinted } from '@/components/one/body';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { words } from '@/components/tabs/parts';
import { useAccentId } from '@/constants/theme';
import type { Settings } from '@/db/settings';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';

type WorkoutView = Settings['workout_view'];

const views: { id: WorkoutView; title: string; dark: number; light: number }[] = [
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
              <Phone picture={pictures[paper.dark ? 'dark' : 'light']} />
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

/** What the phone shows, its muscles in the accent. */
function Phone({ picture }: { picture: number }) {
  const image = useImage(picture);
  const accent = useAccentId();
  return (
    <View style={styles.phone}>
      <Canvas style={StyleSheet.absoluteFill}>
        {image && <Tinted image={image} on={{ x: 0, y: 0, width: WIDTH, height: HEIGHT }} accent={accent} />}
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  views: { flexDirection: 'row', paddingTop: 4 },
  view: { flex: 1, alignItems: 'center', gap: 12 },
  phone: { width: WIDTH, height: HEIGHT, borderRadius: ROUND, borderCurve: 'continuous', overflow: 'hidden' },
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
