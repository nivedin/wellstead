import { useRef, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Glides } from '@/components/glide/glide';
import { useRowTo } from '@/components/glide/to-page';
import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import type { Unit } from '@/db/types';
import { useDb } from '@/db/use-db';
import type { WorkoutSummary } from '@/db/workouts';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { ofClient } from '@/lib/of-client';
import { APART } from '@/lib/tabs/fit';
import { didNames } from '@/lib/tabs/history';
import { formatHoursMinutes, toDisplayWeight } from '@/lib/units';

import type { From } from './menu';
import { EDGE, HEADING_SCALE, PR, useRoom, words } from './parts';

export function HistoryTitle() {
  const paper = usePaper();
  return (
    <Text accessibilityRole="header" maxFontSizeMultiplier={HEADING_SCALE} style={[styles.title, { color: paper.ink }]}>
      History
    </Text>
  );
}

/** A month, and how many workouts it had. */
export function HistoryMonth({ title, count, first }: { title: string; count: number; first: boolean }) {
  const paper = usePaper();
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${title}, ${count} ${count === 1 ? 'workout' : 'workouts'}`}
      style={[styles.month, !first && styles.next]}>
      <Text style={[words.text, words.strong, styles.shrink, { color: paper.ink }]}>{title}</Text>
      <Text style={[words.text, { color: paper.dim }]}>{count}</Text>
    </View>
  );
}

/** The day has this much of a row's left, and what else can be done with it this much of its right. */
const DAY = 54;
const MORE = 44;

type Props = { workout: WorkoutSummary; unit: Unit; onMenu: (workout: WorkoutSummary, from: From) => void };

/** A finished workout by its day: its name and new bests, what it came to, and what was done. */
export function HistoryRow({ workout, unit, onMenu }: Props) {
  const db = useDb();
  const paper = usePaper();
  const more = useRef<ComponentRef<typeof View>>(null);
  const { fontScale, width } = useWindowDimensions();
  const large = fontScale > 1.25;
  const day = DAY * Math.min(MAX_TEXT_SCALE, Math.max(1, fontScale));
  const room = useRoom(width - 2 * EDGE - day - MORE, 15);
  const { name, exercises, record_count: bests, volume_kg: volume, started_at: at } = workout;
  const { as, open } = useRowTo(`history ${workout.id}`);
  const date = new Date(at);
  const line = [
    formatHoursMinutes(((workout.ended_at ?? at) - at) / 1000),
    volume > 0 && `${Math.round(toDisplayWeight(volume, unit)).toLocaleString()} ${unit}`,
  ]
    .filter((fact) => fact !== false)
    // Large text breaks the line between them, never inside one.
    .map((fact) => fact.replaceAll(' ', '\u00A0'))
    .join('\u00A0· ');
  const did = didNames(exercises, room);
  const said = date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[name, bests > 0 && `${bests} ${bests === 1 ? 'record' : 'records'}`, said, line, did].filter(Boolean).join(', ')}
        onPress={() => open({ pathname: '/history/[id]', params: { id: workout.id, ...ofClient(db) } }, name)}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <View style={{ width: day }}>
          <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.day, { color: paper.ink }]}>
            {date.getDate()}
          </Text>
          <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.small, { color: paper.dim }]}>
            {date.toLocaleDateString(undefined, { weekday: 'short' })}
          </Text>
        </View>
        <View style={styles.what}>
          <View style={styles.named}>
            <Glides as={as} style={styles.shrink}>
              <Text numberOfLines={large ? 2 : 1} style={[words.text, words.strong, { color: paper.ink }]}>
                {name}
              </Text>
            </Glides>
            {bests > 0 && <PR>{`${bests} ${bests === 1 ? 'PR' : 'PRs'}`}</PR>}
          </View>
          <Text numberOfLines={large ? 3 : 1} style={[words.text, { color: paper.dim }]}>
            {line}
          </Text>
          <Text numberOfLines={large ? 4 : 2} style={[words.small, styles.did, { color: paper.dim }]}>
            {did}
          </Text>
        </View>
      </Pressable>
      <Pressable
        ref={more}
        accessibilityRole="button"
        accessibilityLabel={`${name}, Options`}
        onPress={() => onMenu(workout, more)}
        style={({ pressed }) => [styles.more, pressed && styles.faded]}>
        <Icon ios="ellipsis" android="more_horiz" size={20} color={paper.dim} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { marginTop: APART, marginBottom: 18, paddingHorizontal: EDGE, fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.7 },
  month: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingHorizontal: EDGE, paddingTop: 6, paddingBottom: 4 },
  next: { paddingTop: 34 },
  row: { flexDirection: 'row', paddingVertical: 15, paddingLeft: EDGE, paddingRight: EDGE + MORE },
  pressed: { opacity: 0.55 },
  day: { fontSize: 28, lineHeight: 30, fontWeight: '700', letterSpacing: -0.84, fontVariant: ['tabular-nums'] },
  what: { flex: 1 },
  named: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shrink: { flexShrink: 1 },
  did: { marginTop: 3 },
  more: { position: 'absolute', right: 8, top: 5, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  faded: { opacity: 0.4 },
});
