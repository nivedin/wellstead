import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { trainsOf, type Kind, type PlannedTemplate } from '@/lib/onboarding/plan';
import { dayOf, turnsOf, type Page } from '@/lib/onboarding/layout';
import type { Spot } from '@/lib/onboarding/pieces';

import { TEXT_SCALE } from '../leaf';
import { WordLine } from '../word-line';

/** Each weekday, from Monday, in full and as short as it goes. */
export const weekdays = Array.from({ length: 7 }, (_, i) => {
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
  /** What a day can be: null for rest. */
  choices: (day: number) => readonly (Kind | null)[];
  /** The accent, as it is in text. */
  accent: string;
  onTap: (day: number) => void;
  /** From training to rest, or back. */
  onTurn: (day: number) => void;
  onGive: (day: number, kind: Kind | null) => void;
};

/** The week, a plate a day on one bar. A tap says a day in large type and turns it to rest and back, and its workout is taken to another by a finger. */
export function Days({ page, spot, week, touched, choices, accent, onTap, onTurn, onGive }: Props) {
  const paper = usePaper();
  const { side, wide } = page;
  const day = dayOf(page);
  const on = week[touched];
  const trains = on ? trainsOf(on) : '';
  const tall = Math.min(day.top - spot.y - 4, UNDER * spot.k);
  const options = choices(touched);
  const isOn = (kind: Kind | null, day: number) => kind === (week[day]?.name ?? null);
  /** For a screen reader: a workout up or down. */
  const step = (day: number, way: 1 | -1) => {
    const all = choices(day);
    onGive(day, all[(all.findIndex((kind) => isOn(kind, day)) + way + all.length) % all.length]);
  };
  return (
    <>
      <View style={[styles.week, { left: side, width: wide, top: spot.y - OVER * spot.k, height: OVER * spot.k + tall }]}>
        {weekdays.map(({ name, letter }, i) => {
          const workout = week[i];
          return (
            <Pressable
              key={name}
              accessibilityRole="adjustable"
              accessibilityLabel={name}
              accessibilityValue={{ text: workout?.name ?? 'Rest' }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
              onAccessibilityAction={({ nativeEvent: { actionName } }) =>
                actionName === 'activate' ? onTurn(i) : step(i, actionName === 'increment' ? 1 : -1)
              }
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onTap(i);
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
      <View
        accessible
        accessibilityLiveRegion="polite"
        accessibilityLabel={[weekdays[touched].name, on?.name ?? 'Rest', trains].filter(Boolean).join(', ')}
        style={[styles.said, { left: side, width: wide, top: day.top, height: day.tall }]}
      />
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <Text maxFontSizeMultiplier={TEXT_SCALE} style={[styles.name, { left: side, top: day.top, color: paper.dim }]}>
          {weekdays[touched].name}
        </Text>
        <WordLine
          area={turnsOf(page)}
          words={options.map((kind) => kind ?? 'Rest')}
          at={options.findIndex((kind) => isOn(kind, touched))}
          of={touched}
          under={trains}
          onChoose={(i) => onGive(touched, options[i])}
        />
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
  said: { position: 'absolute', pointerEvents: 'none' },
  name: { position: 'absolute', fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
});
