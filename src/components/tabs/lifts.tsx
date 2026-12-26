import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import type { Lift } from '@/db/lifts';
import type { Unit } from '@/db/types';
import { withoutEquipment } from '@/lib/labels';
import { toDisplayWeight } from '@/lib/units';

import { EDGE, HEADING_SCALE, PR, words } from './parts';
import { PrintView } from './print';
import { Thread } from './thread';

const GAP = 14;

/** An estimate is no finer than the whole kilogram or pound. */
const whole = (kg: number, unit: Unit) => Math.round(toDisplayWeight(kg, unit));

type Props = { lifts: Lift[]; start: number; end: number; unit: Unit };

/** Each lift's estimated 1RM, and how it got there from `start` to `end`, two to a row. One opens its exercise. */
export function Lifts({ lifts, start, end, unit }: Props) {
  const width = (useWindowDimensions().width - 2 * EDGE - GAP) / 2;
  const short = lifts.map((lift) => withoutEquipment(lift.name));
  return (
    <View style={styles.lifts}>
      {lifts.map((lift, i) => (
        <LiftView
          key={lift.exercise_id}
          lift={lift}
          // Two lifts of one name, like a barbell and a dumbbell bench, keep their equipment.
          name={short.filter((name) => name === short[i]).length > 1 ? lift.name : short[i]}
          start={start}
          end={end}
          unit={unit}
          width={width}
        />
      ))}
    </View>
  );
}

function LiftView({ lift, name, start, end, unit, width }: Omit<Props, 'lifts'> & { lift: Lift; name: string; width: number }) {
  const c = useColors();
  const paper = usePaper();
  const points = useMemo(() => lift.sessions.map((s) => ({ at: s.at, value: s.e1rm })), [lift.sessions]);
  const last = whole(lift.sessions[lift.sessions.length - 1].e1rm, unit);
  const gain = last - whole(lift.sessions[0].e1rm, unit);
  const change = gain === 0 ? 'Same' : `${gain > 0 ? '+' : '−'}${Math.abs(gain)} ${unit}`;
  const figure = String(last);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, `${last} ${unit}`, change, lift.newBest && 'New Best'].filter(Boolean).join(', ')}
      onPress={() => router.push({ pathname: '/exercise/[id]', params: { id: lift.exercise_id } })}
      style={({ pressed }) => [styles.lift, { width }, pressed && styles.pressed]}>
      <View style={styles.figures}>
        <Text allowFontScaling={false} style={[styles.figure, figure.length > 3 && styles.long, { color: paper.ink }]}>
          {figure}
        </Text>
        <Text allowFontScaling={false} style={[styles.unit, { color: paper.dim }]}>
          {unit}
        </Text>
      </View>
      <PrintView print={{ of: 'lifter', name: lift.name, muscle: lift.muscle }} width={150} style={styles.picture} />
      <Thread points={points} start={start} end={end} width={width} height={34} up={gain > 0} style={styles.thread} />
      <View style={styles.words}>
        <Text numberOfLines={2} maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, words.strong, { color: paper.ink }]}>
          {name}
        </Text>
        <View style={styles.change}>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={HEADING_SCALE}
            style={[words.small, gain > 0 ? [words.strong, { color: c.accent }] : { color: paper.dim }]}>
            {change}
          </Text>
          {lift.newBest && <PR />}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  lifts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: GAP, rowGap: 26 },
  lift: { minHeight: 232 },
  pressed: { opacity: 0.55 },
  figures: { position: 'absolute', left: -3, top: 0, flexDirection: 'row' },
  // Their lines are the font's own height, which both platforms place alike; the digits start level with the unit.
  figure: { fontSize: 76, lineHeight: 91, marginTop: -11, fontWeight: '700', letterSpacing: -3.8 },
  long: { fontSize: 56, lineHeight: 67, marginTop: -6, letterSpacing: -2.6 },
  unit: { marginLeft: 6, fontSize: 17, lineHeight: 24, fontWeight: '600', letterSpacing: -0.2 },
  picture: { position: 'absolute', right: -8, top: 42 },
  thread: { position: 'absolute', left: 0, top: 144 },
  words: { marginTop: 184 },
  change: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
