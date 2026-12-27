import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { Sheet, SheetButton } from '@/components/sheet';
import { Wheel, WHEEL_HEIGHT, WHEEL_ROW } from '@/components/wheel';
import type { ReminderTime } from '@/lib/reminder-times';

/** Whether times are written with AM and PM in this phone's language: 1 PM, not 13. */
export const hour12 = !new Date(2023, 0, 1, 13).toLocaleTimeString(undefined, { hour: 'numeric' }).includes('13');

// A 12-hour clock starts at 12, so the hour's place on the wheel is the hour past noon or midnight.
const hours = hour12
  ? Array.from({ length: 12 }, (_, i) => String(i || 12))
  : Array.from({ length: 24 }, (_, i) => String(i));
const minutes = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
const halves = ['AM', 'PM'];

type Props = {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** The time the wheels open on. */
  time: ReminderTime;
  onDone: (time: ReminderTime) => void;
  /** A second choice under the button: "Turn Off". */
  other?: { title: string; onPress: () => void };
};

/** Picking a time of day on wheels, as the phone's language writes it. */
export function TimeSheet({ visible, onClose, title, time, onDone, other }: Props) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title} fixed>
      <Time
        time={time}
        onDone={(picked) => {
          onClose();
          onDone(picked);
        }}
        other={
          other && {
            title: other.title,
            onPress: () => {
              onClose();
              other.onPress();
            },
          }
        }
      />
    </Sheet>
  );
}

function Time({ time, onDone, other }: Pick<Props, 'time' | 'onDone' | 'other'>) {
  const paper = usePaper();
  const [hour, setHour] = useState(time.hour);
  const [minute, setMinute] = useState(time.minute);

  return (
    <>
      <View style={styles.wheels}>
        <View style={[styles.band, { backgroundColor: paper.quiet }]} />
        <Wheel
          label="Hour"
          values={hours}
          index={hour12 ? hour % 12 : hour}
          onChange={(i) => setHour((was) => (hour12 ? i + (was < 12 ? 0 : 12) : i))}
          color={paper.ink}
          width={56}
        />
        <Text style={[styles.mark, { color: paper.ink }]}>:</Text>
        <Wheel
          label="Minute"
          values={minutes}
          index={minute}
          onChange={setMinute}
          color={paper.ink}
          width={56}
          align="left"
        />
        {hour12 && (
          <Wheel
            label="AM or PM"
            values={halves}
            index={hour < 12 ? 0 : 1}
            onChange={(i) => setHour((was) => (was % 12) + i * 12)}
            color={paper.ink}
            width={64}
            align="left"
          />
        )}
      </View>
      <View style={styles.actions}>
        <GoButton
          kind="done"
          title="Done"
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onDone({ hour, minute });
          }}
        />
        {other && <SheetButton title={other.title} tone="cancel" onPress={other.onPress} />}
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
  mark: { fontSize: 26, fontWeight: '600', paddingHorizontal: 4 },
  actions: { marginTop: 10, gap: 4 },
});
