import { router } from 'expo-router';
import { StyleSheet, Text, useColorScheme, useWindowDimensions, View } from 'react-native';

import { PressScale } from '@/components/press-scale';
import { spacing, useColors } from '@/constants/theme';
import type { DayWorkout } from '@/db/streak';
import { useDb } from '@/db/use-db';
import { addDays, startOfWeek } from '@/lib/days';
import { ofClient } from '@/lib/of-client';
import { weekDays, type WeekDay } from '@/lib/today';

import { BarPicture } from './bar-picture';
import type { DayPlate } from './bar-scene';

const LARGEST = 44;

const plates: Record<WeekDay, DayPlate['day']> = {
  done: 'done',
  today: 'open',
  next: 'open',
  none: 'open',
  rest: 'rest',
  restToday: 'rest',
  restNext: 'rest',
};

const said: Record<WeekDay, string> = {
  done: 'Trained',
  today: 'Today',
  next: 'Planned',
  rest: 'Rest Day',
  restToday: 'Today, Rest Day',
  restNext: 'Rest Day',
  none: '',
};

export type Week = { workouts: (DayWorkout | null)[]; planned: Set<number> };

type Props = {
  today: number;
  /** Undefined until known, while the row keeps its place. */
  week: Week | undefined;
  /** A day trained opens its workout. */
  opens?: boolean;
};

/** This week as seven plates, Monday first: a tick on each day trained, a moon on each for rest, and today's rim lit. */
export function WeekDays({ today, week, opens }: Props) {
  const db = useDb();
  const trained = week?.workouts.flatMap((workout, i) => (workout ? [i] : [])) ?? [];
  const days = week && weekDays(today, trained, week.planned);
  return (
    <WeekPlates
      today={today}
      look={(_, i) => {
        const day = days?.[i];
        const workout = week?.workouts[i];
        return {
          plate: day && plates[day],
          // What's still to come, or had no plan, stands back.
          faint: day === 'restNext' || day === 'none',
          said: [workout?.name, day && said[day]].filter(Boolean).join(', '),
          onPress:
            opens && workout
              ? () => router.push({ pathname: '/history/[id]', params: { id: workout.id, ...ofClient(db) } })
              : undefined,
        };
      }}
    />
  );
}

type DayLook = {
  /** Undefined until known, while its place is kept. */
  plate: DayPlate['day'] | undefined;
  faint: boolean;
  /** Said after the day's name. */
  said: string;
  onPress?: () => void;
};

/** A week as seven plates, Monday first, today's rim lit. `look` is a day's, by its start and its place. */
export function WeekPlates({ today, look }: { today: number; look: (start: number, i: number) => DayLook }) {
  const c = useColors();
  const dark = useColorScheme() === 'dark';
  const { width } = useWindowDimensions();
  const size = Math.min(LARGEST, Math.floor((width - 72) / 7));
  const monday = startOfWeek(today);

  return (
    <View style={styles.row}>
      {Array.from({ length: 7 }, (_, i) => {
        const start = addDays(monday, i);
        const lit = start === today;
        const { plate, faint, said, onPress } = look(start, i);
        const named = (weekday: 'long' | 'narrow') => new Date(start).toLocaleDateString(undefined, { weekday });
        const shown = (
          <>
            <View style={{ width: size, height: size, opacity: faint ? 0.5 : 1 }}>
              {plate && <BarPicture what={{ day: plate, lit, dark }} width={size} height={size} />}
            </View>
            <Text
              style={[styles.letter, lit ? { color: c.text, fontWeight: '700' } : { color: c.textSecondary }]}
              maxFontSizeMultiplier={1.4}>
              {named('narrow')}
            </Text>
          </>
        );
        const label = [named('long'), said].filter(Boolean).join(', ');
        return onPress ? (
          <PressScale key={i} accessibilityLabel={label} scale={0.92} hitSlop={4} onPress={onPress} style={styles.day}>
            {shown}
          </PressScale>
        ) : (
          <View key={i} accessible accessibilityLabel={label} style={styles.day}>
            {shown}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: spacing.xs + 2 },
  letter: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
});
