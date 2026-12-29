import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Glides } from '@/components/glide/glide';
import { useRowTo } from '@/components/glide/to-page';
import { usePaper } from '@/components/one/paper';
import { Quiet } from '@/components/page/parts';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { PrintView } from '@/components/tabs/print';
import { hour12 } from '@/components/time-sheet';
import { useColors } from '@/constants/theme';
import type { Unit } from '@/db/types';
import { useDb } from '@/db/use-db';
import type { WorkoutDetail } from '@/db/workouts';
import type { ExerciseTime } from '@/lib/exercise-time';
import { inBrackets, withoutEquipment } from '@/lib/labels';
import { ofClient } from '@/lib/of-client';
import { setTitle } from '@/lib/one/words';
import { formatTimeSpan } from '@/lib/reminder-times';
import { setLabels } from '@/lib/set-format';
import { useSheetParams } from '@/lib/sheet-route';
import { formatHoursMinutes } from '@/lib/units';

import { SetLine } from './set-line';

/** Who does it, small, at the right, and the room the words leave for them. */
const LIFTER = 118;
const ROOM = 98;

type Props = {
  entry: WorkoutDetail['exercises'][number];
  supersetLabel?: string;
  time?: ExerciseTime;
  unit: Unit;
  records: ReadonlySet<string>;
};

/** An exercise as it was done: when, and its sets under one another. Its name opens its own page. */
export function Entry({ entry, supersetLabel, time, unit, records }: Props) {
  const db = useDb();
  const c = useColors();
  const paper = usePaper();
  const sheet = useSheetParams();
  const { as, open } = useRowTo(`entry ${entry.id}`);
  const { exercise, sets } = entry;
  const { kind } = exercise;
  const equipment = inBrackets(exercise.name);
  const labels = setLabels(sets);
  // A share under a minute still reads as one, never as nothing at all.
  const took =
    time &&
    `${formatTimeSpan(time.start, time.end, hour12, true).join(' – ')} · ${formatHoursMinutes(Math.max(time.seconds, 60))}`;
  return (
    <View style={styles.entry}>
      <PrintView
        print={{ of: 'lifter', name: exercise.name, muscle: exercise.muscle }}
        width={LIFTER}
        style={styles.lifter}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[supersetLabel, exercise.name, took].filter(Boolean).join(', ')}
        onPress={() =>
          open({ pathname: '/exercise/[id]', params: { id: entry.exercise_id, ...sheet, ...ofClient(db) } }, withoutEquipment(exercise.name))
        }
        style={({ pressed }) => [styles.head, pressed && styles.pressed]}>
        <View style={styles.named}>
          {supersetLabel && (
            <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.name, { color: c.accent }]}>
              {supersetLabel}
            </Text>
          )}
          <Glides as={as} style={styles.shrinks}>
            <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.name, { color: paper.ink }]}>
              {withoutEquipment(exercise.name)}
              {equipment && <Quiet>{`  ${equipment}`}</Quiet>}
            </Text>
          </Glides>
        </View>
        {took && (
          <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.small, styles.took, { color: paper.dim }]}>
            {took}
          </Text>
        )}
      </Pressable>
      {entry.notes !== '' && <Text style={[words.text, styles.note, { color: paper.ink }]}>{entry.notes}</Text>}
      <View style={styles.sets}>
        {sets.map((set, i) => (
          <SetLine
            key={set.id}
            set={set}
            label={labels[i]}
            said={setTitle(sets, set)}
            kind={kind}
            unit={exercise.unit ?? unit}
            record={records.has(set.id)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  entry: { paddingHorizontal: EDGE },
  lifter: { position: 'absolute', right: EDGE - 12, top: -14 },
  head: { paddingRight: ROOM },
  pressed: { opacity: 0.55 },
  named: { flexDirection: 'row', gap: 9 },
  shrinks: { flexShrink: 1 },
  name: { fontSize: 22, lineHeight: 27, fontWeight: '700', letterSpacing: -0.62 },
  took: { marginTop: 3 },
  note: { marginTop: 10, paddingRight: ROOM },
  sets: { marginTop: 12 },
});
