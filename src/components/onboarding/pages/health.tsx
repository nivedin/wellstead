import { StyleSheet, Text, View } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { listOf, type Page } from '@/lib/onboarding/layout';

import { TEXT_SCALE } from '../leaf';

/** What it's read for and what's saved to it. Android's isn't asked for a weight or a height. */
const lists =
  process.env.EXPO_OS === 'ios'
    ? { Reads: 'Weight, height, steps, heart rate', Saves: 'Workouts, weight' }
    : { Reads: 'Steps', Saves: 'Workouts, weight, heart rate' };

export function Health({ page }: { page: Page }) {
  const paper = usePaper();
  return (
    <View style={[styles.list, { top: listOf(page).top, left: page.side, right: page.side }]}>
      {Object.entries(lists).map(([name, what]) => (
        <View key={name} accessible>
          <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.name, { color: paper.dim }]}>
            {name}
          </Text>
          <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={TEXT_SCALE} style={[styles.what, { color: paper.ink }]}>
            {what}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { position: 'absolute', gap: 18 },
  name: { fontSize: 15, lineHeight: 20, letterSpacing: -0.1 },
  what: { fontSize: 20, lineHeight: 26, fontWeight: '600', letterSpacing: -0.3 },
});
