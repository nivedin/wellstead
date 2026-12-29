import { StyleSheet, Text, useWindowDimensions } from 'react-native';

import { words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import type { Unit } from '@/db/types';
import type { WorkoutSummary } from '@/db/workouts';
import { formatHoursMinutes, toDisplayWeight } from '@/lib/units';

import { DayRow } from './day-row';

type Props = { workout: WorkoutSummary; unit: Unit };

/** A finished workout by its day: its name, what it came to, and its new bests. */
export function WorkoutRow({ workout: w, unit }: Props) {
  const c = useColors();
  const large = useWindowDimensions().fontScale > 1.25;
  const detail = [
    formatHoursMinutes(((w.ended_at ?? w.started_at) - w.started_at) / 1000),
    w.volume_kg > 0 && `${Math.round(toDisplayWeight(w.volume_kg, unit)).toLocaleString()} ${unit}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const bests = w.record_count === 0 ? null : w.record_count === 1 ? 'New Best' : `${w.record_count} New Bests`;
  const day = new Date(w.started_at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <DayRow
      at={w.started_at}
      under="weekday"
      label={[day, w.name, detail, bests].filter(Boolean).join(', ')}
      title={w.name}
      detail={large && bests ? `${detail} · ${bests}` : detail}
      workout={{ id: w.id, name: w.name, in: 'title' }}>
      {bests && !large && (
        <Text numberOfLines={1} style={[words.small, styles.bests, { color: c.accent }]}>
          {bests}
        </Text>
      )}
    </DayRow>
  );
}

const styles = StyleSheet.create({ bests: { alignSelf: 'center' } });
