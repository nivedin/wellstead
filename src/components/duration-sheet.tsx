import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { Sheet } from '@/components/sheet';
import { Wheel, WHEEL_HEIGHT, WHEEL_ROW } from '@/components/wheel';
import type { Workout } from '@/db/types';
import { updateWorkout } from '@/db/workouts';

const hours = Array.from({ length: 24 }, (_, i) => String(i));
const minutes = Array.from({ length: 60 }, (_, i) => String(i));
const MINUTE = 60_000;

type Timed = Pick<Workout, 'id' | 'started_at' | 'ended_at'>;

/** Correcting how long a finished workout took, such as one left running: call `open`, and render `sheet`. */
export function useDurationSheet(workout: Timed) {
  const [visible, setVisible] = useState(false);

  const sheet = (
    <Sheet visible={visible} onClose={() => setVisible(false)} title="Duration" fixed>
      <Duration workout={workout} onSaved={() => setVisible(false)} />
    </Sheet>
  );

  return { open: () => setVisible(true), sheet };
}

function Duration({ workout, onSaved }: { workout: Timed; onSaved: () => void }) {
  const db = useSQLiteContext();
  const paper = usePaper();
  const longest = hours.length * minutes.length - 1;
  const [start] = useState(() =>
    Math.min(longest, Math.round(((workout.ended_at ?? workout.started_at) - workout.started_at) / MINUTE)),
  );
  const [hour, setHour] = useState(Math.floor(start / 60));
  const [minute, setMinute] = useState(start % 60);

  const save = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const total = hour * 60 + minute;
    // Untouched wheels leave the time as it was, seconds and all.
    if (total !== start) await updateWorkout(db, workout.id, { ended_at: workout.started_at + total * MINUTE });
    onSaved();
  };

  return (
    <>
      <View style={styles.wheels}>
        <View style={[styles.band, { backgroundColor: paper.quiet }]} />
        <Wheel label="Hours" values={hours} index={hour} onChange={setHour} color={paper.ink} width={56} />
        <Text style={[styles.unit, { color: paper.ink }]}>h</Text>
        <Wheel label="Minutes" values={minutes} index={minute} onChange={setMinute} color={paper.ink} width={72} />
        <Text style={[styles.unit, { color: paper.ink }]}>min</Text>
      </View>
      <View style={styles.action}>
        <GoButton kind="save" title="Save" onPress={save} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  wheels: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: WHEEL_HEIGHT },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: WHEEL_ROW,
    borderRadius: 14,
    borderCurve: 'continuous',
  },
  unit: { fontSize: 20, fontWeight: '600', marginLeft: 8 },
  action: { marginTop: 10 },
});
