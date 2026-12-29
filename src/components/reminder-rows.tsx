import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';

import { FormRow, type Mark } from '@/components/form';
import { hour12, TimeSheet } from '@/components/time-sheet';
import type { Settings } from '@/db/settings';
import { formatReminderTime, parseReminderTime, type ReminderTime } from '@/lib/reminder-times';
import { useRemindersAllowed } from '@/lib/water-reminders';
import { turnOffReminder, turnOnReminder, type TrainingReminder } from '@/lib/workout-reminders';

// 1 January 2023 was a Sunday.
export const dayName = (weekday: number) =>
  new Date(2023, 0, 1 + weekday).toLocaleDateString(undefined, { weekday: 'long' });

/** `first` is where the wheels open before a time has been picked. */
const reminders: { setting: TrainingReminder; label: string; icon: Mark; day?: string; first: ReminderTime }[] = [
  {
    setting: 'evening_reminder',
    label: 'Evening Before',
    icon: { ios: 'moon.fill', android: 'bedtime', filled: true },
    first: { hour: 21, minute: 0 },
  },
  {
    setting: 'workout_reminder',
    label: 'Workout Day',
    icon: { ios: 'bell.fill', android: 'notifications', filled: true },
    first: { hour: 18, minute: 0 },
  },
  {
    setting: 'review_reminder',
    label: 'Weekly Review',
    icon: { ios: 'chart.bar.fill', android: 'bar_chart' },
    day: dayName(0),
    first: { hour: 20, minute: 0 },
  },
];

/** When each reminder about training comes: beside the week they're about, and in Settings. */
export function ReminderRows({ settings }: { settings: Settings }) {
  const db = useSQLiteContext();
  const allowed = useRemindersAllowed();
  const [open, setOpen] = useState<TrainingReminder | null>(null);
  return reminders.map(({ setting, label, icon, day, first }) => {
    const time = parseReminderTime(settings[setting]);
    // A time only if it can remind: with notifications refused it reads Off, and setting it asks again.
    const on = time && allowed !== false ? time : null;
    return [
      <FormRow
        key={setting}
        icon={icon}
        label={label}
        value={on ? [day, formatReminderTime(on, hour12)].filter(Boolean).join(' ') : 'Off'}
        onPress={() => setOpen(setting)}
      />,
      <TimeSheet
        key={`${setting} time`}
        visible={open === setting}
        onClose={() => setOpen(null)}
        title={label}
        time={time ?? first}
        onDone={(picked) => turnOnReminder(db, setting, picked)}
        other={on ? { title: 'Turn Off', onPress: () => turnOffReminder(db, setting) } : undefined}
      />,
    ];
  });
}
