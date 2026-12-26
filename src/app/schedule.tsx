import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet } from 'react-native';

import { Button } from '@/components/button';
import { FormGroup, FormRow } from '@/components/form';
import { Menu } from '@/components/menu';
import { hour12, TimeSheet } from '@/components/time-sheet';
import { spacing, useColors } from '@/constants/theme';
import { getSchedule, setScheduleDay } from '@/db/schedule';
import { listTemplates } from '@/db/templates';
import { useQuery, useSettings } from '@/db/use-query';
import { formatReminderTime, parseReminderTime, type ReminderTime } from '@/lib/reminder-times';
import { useRemindersAllowed } from '@/lib/water-reminders';
import { turnOffReminder, turnOnReminder, type TrainingReminder } from '@/lib/workout-reminders';

/** Weekdays as `Date.getDay` numbers them, Monday first. */
const week = [1, 2, 3, 4, 5, 6, 0];
// 1 January 2023 was a Sunday.
const dayName = (weekday: number) =>
  new Date(2023, 0, 1 + weekday).toLocaleDateString(undefined, { weekday: 'long' });

/** `first` is where the wheels open before a time has been picked. */
const reminders: { setting: TrainingReminder; label: string; day?: string; first: ReminderTime }[] = [
  { setting: 'evening_reminder', label: 'Evening Before', first: { hour: 21, minute: 0 } },
  { setting: 'workout_reminder', label: 'Workout Day', first: { hour: 18, minute: 0 } },
  { setting: 'review_reminder', label: 'Weekly Review', day: dayName(0), first: { hour: 20, minute: 0 } },
];

/** Which template each day of the week is for, and when the reminders come. */
export default function ScheduleScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const schedule = useQuery(getSchedule, []);
  const templates = useQuery(listTemplates, []);
  const settings = useSettings();
  const allowed = useRemindersAllowed(db);
  const [open, setOpen] = useState<TrainingReminder | null>(null);

  if (!schedule || !templates || !settings) return null;

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}>
      <Stack.Screen
        options={{
          title: 'Weekly Schedule',
          headerRight:
            Platform.OS === 'ios'
              ? () => <Button title="Done" size="small" header onPress={() => router.back()} />
              : undefined,
        }}
      />
      <FormGroup>
        {week.map((weekday, i) => {
          const planned = templates.find((t) => t.id === schedule.get(weekday));
          return (
            <Menu
              key={weekday}
              fill
              title={dayName(weekday)}
              actions={[
                { title: 'Rest', selected: !planned, onPress: () => setScheduleDay(db, weekday, null) },
                ...templates.map((t) => ({
                  title: t.name,
                  selected: t.id === planned?.id,
                  onPress: () => setScheduleDay(db, weekday, t.id),
                })),
              ]}>
              <FormRow label={dayName(weekday)} value={planned?.name ?? 'Rest'} separator={i > 0} />
            </Menu>
          );
        })}
      </FormGroup>
      <FormGroup title="Reminders">
        {reminders.map(({ setting, label, day, first }, i) => {
          const time = parseReminderTime(settings[setting]);
          // A time only if it can remind: with notifications refused it reads Off, and setting it asks again.
          const on = time && allowed !== false ? time : null;
          return (
            <Pressable
              key={setting}
              accessibilityRole="button"
              onPress={() => setOpen(setting)}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
              <FormRow
                label={label}
                value={on ? [day, formatReminderTime(on, hour12)].filter(Boolean).join(' ') : 'Off'}
                separator={i > 0}
              />
              <TimeSheet
                visible={open === setting}
                onClose={() => setOpen(null)}
                title={label}
                time={time ?? first}
                onDone={(picked) => turnOnReminder(db, setting, picked)}
                other={on ? { title: 'Turn Off', onPress: () => turnOffReminder(db, setting) } : undefined}
              />
            </Pressable>
          );
        })}
      </FormGroup>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.lg },
});
