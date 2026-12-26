import { router } from 'expo-router';
import { useRef, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import type { Unit } from '@/db/types';
import type { WorkoutSummary } from '@/db/workouts';
import { didNames } from '@/lib/tabs/history';
import { stanceOf } from '@/lib/tabs/stance';
import { formatHoursMinutes, toDisplayWeight } from '@/lib/units';

import type { From } from './menu';
import { EDGE, HEADING_SCALE, PR, useRoom, words } from './parts';
import { PrintView } from './print';

export function HistoryTitle() {
  const paper = usePaper();
  return (
    <Text accessibilityRole="header" maxFontSizeMultiplier={HEADING_SCALE} style={[styles.title, { color: paper.ink }]}>
      History
    </Text>
  );
}

/** A month, and how many workouts it had. */
export function HistoryMonth({ title, count }: { title: string; count: number }) {
  const paper = usePaper();
  return (
    <Text accessibilityRole="header" style={[words.text, styles.month, { color: paper.dim }]}>
      <Text style={[words.strong, { color: paper.ink }]}>{title}</Text>
      {`  ${count} ${count === 1 ? 'workout' : 'workouts'}`}
    </Text>
  );
}

/** Who did it, at the right of its row, and the room kept for them. */
const FIGURE = 71;
const BESIDE = 78;

type Props = { workout: WorkoutSummary; unit: Unit; onMenu: (workout: WorkoutSummary, from: From) => void };

/** A finished workout: its name and new bests, when it was and what it came to, and what was done. */
export function HistoryRow({ workout, unit, onMenu }: Props) {
  const paper = usePaper();
  const more = useRef<ComponentRef<typeof View>>(null);
  const { fontScale, width } = useWindowDimensions();
  const large = fontScale > 1.25;
  const room = useRoom(width - 2 * EDGE - BESIDE, 15);
  const { name, exercises, record_count: bests, volume_kg: volume, started_at: at } = workout;
  const day = new Date(at).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const line = [
    day,
    formatHoursMinutes(((workout.ended_at ?? at) - at) / 1000),
    volume > 0 && `${Math.round(toDisplayWeight(volume, unit)).toLocaleString()} ${unit}`,
  ]
    .filter((fact) => fact !== false)
    // Large text breaks the line between them, never inside one.
    .map((fact) => fact.replaceAll(' ', '\u00A0'))
    .join('\u00A0· ');
  const did = didNames(exercises, room);
  const { pose, glow } = stanceOf(exercises.map(({ name: of, muscle, set_count }) => ({ name: of, muscle, sets: set_count })));

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[name, bests > 0 && `${bests} ${bests === 1 ? 'record' : 'records'}`, line, did].filter(Boolean).join(', ')}
        onPress={() => router.push({ pathname: '/train/history/[id]', params: { id: workout.id } })}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <PrintView print={{ of: 'line', pose, glow, small: true }} width={FIGURE} style={styles.figure} />
        <View style={styles.named}>
          <Text numberOfLines={large ? 2 : 1} style={[words.text, words.strong, styles.shrink, { color: paper.ink }]}>
            {name}
          </Text>
          {bests > 0 && <PR>{`${bests} PR`}</PR>}
        </View>
        <Text numberOfLines={large ? 3 : 1} style={[words.text, { color: paper.dim }]}>
          {line}
        </Text>
        <Text numberOfLines={large ? 4 : 2} style={[words.small, styles.did, { color: paper.dim }]}>
          {did}
        </Text>
      </Pressable>
      <Pressable
        ref={more}
        accessibilityRole="button"
        accessibilityLabel={`${name}, Options`}
        onPress={() => onMenu(workout, more)}
        style={({ pressed }) => [styles.more, pressed && styles.faded]}>
        <Icon ios="ellipsis" android="more_horiz" size={20} color={paper.ink} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { paddingHorizontal: EDGE, fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.7 },
  month: { paddingHorizontal: EDGE, paddingTop: 24, paddingBottom: 2 },
  row: { minHeight: 122, paddingVertical: 14, paddingLeft: EDGE, paddingRight: EDGE + BESIDE },
  pressed: { opacity: 0.55 },
  figure: { position: 'absolute', right: EDGE + 20, top: 4 },
  named: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shrink: { flexShrink: 1 },
  did: { marginTop: 2 },
  more: { position: 'absolute', right: 8, top: 4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: 0.72 },
  faded: { opacity: 0.4 },
});
