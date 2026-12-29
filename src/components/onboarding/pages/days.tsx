import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePaper } from '@/components/one/paper';
import type { PlannedTemplate } from '@/lib/onboarding/plan';
import { trainsOf } from '@/lib/onboarding/plan';
import { dayOf, type Page } from '@/lib/onboarding/layout';
import type { Spot } from '@/lib/onboarding/pieces';

import { TEXT_SCALE } from '../leaf';

/** Each weekday, from Monday, in full and as short as it goes. */
const weekdays = Array.from({ length: 7 }, (_, i) => {
  const day = new Date(2024, 0, 1 + i);
  return { name: day.toLocaleDateString(undefined, { weekday: 'long' }), letter: day.toLocaleDateString(undefined, { weekday: 'narrow' }) };
});

/** How far over the bar's middle a day is touched, and how far under it its words are. */
const OVER = 90;
const UNDER = 148;

type Props = {
  page: Page;
  spot: Spot;
  /** Each day's workout, from Monday: null for a day of rest. */
  week: readonly (PlannedTemplate | null)[];
  /** The day that's in large type. */
  touched: number;
  /** The accent, as it is in text. */
  accent: string;
  onTurn: (day: number) => void;
};

/** The week, a plate a day on one bar. A tap turns training into rest and back, and says the day in large type. */
export function Days({ page, spot, week, touched, accent, onTurn }: Props) {
  const paper = usePaper();
  const { side, wide } = page;
  const day = dayOf(page);
  const on = week[touched];
  const tall = Math.min(day.top - spot.y - 4, UNDER * spot.k);
  return (
    <>
      <View style={[styles.week, { left: side, width: wide, top: spot.y - OVER * spot.k, height: OVER * spot.k + tall }]}>
        {weekdays.map(({ name, letter }, i) => {
          const workout = week[i];
          return (
            <Pressable
              key={name}
              accessibilityRole="checkbox"
              accessibilityLabel={name}
              accessibilityValue={{ text: workout?.name ?? 'Rest' }}
              accessibilityState={{ checked: workout !== null }}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onTurn(i);
              }}
              style={({ pressed }) => [styles.day, pressed && styles.pressed]}>
              <Text allowFontScaling={false} style={[styles.letter, { color: i === touched ? accent : paper.dim }]}>
                {letter}
              </Text>
              <Text
                allowFontScaling={false}
                numberOfLines={1}
                style={[styles.short, workout ? { color: paper.ink, fontWeight: '600' } : { color: 'rgba(255, 255, 255, 0.5)' }]}>
                {workout ? workout.name.split(' ')[0] : 'Rest'}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View accessible accessibilityLiveRegion="polite" pointerEvents="none" style={[styles.told, { left: side, right: side, top: day.top }]}>
        <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.words, { color: paper.dim }]}>
          {weekdays[touched].name}
        </Text>
        <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={TEXT_SCALE} style={[styles.workout, { color: paper.ink }]}>
          {on?.name ?? 'Rest'}
        </Text>
        <Text numberOfLines={1} maxFontSizeMultiplier={TEXT_SCALE} style={[styles.words, { color: paper.dim }]}>
          {on ? trainsOf(on) : ''}
        </Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  week: { position: 'absolute', flexDirection: 'row' },
  day: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  letter: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  short: { fontSize: 13, lineHeight: 18, marginTop: 1 },
  told: { position: 'absolute' },
  words: { fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  workout: { fontSize: 40, lineHeight: 46, fontWeight: '700', letterSpacing: -1.2 },
});
