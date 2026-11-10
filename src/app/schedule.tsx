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
import { formatReminderTime, parseReminderTime } from '@/lib/reminder-times';
import { useRemindersAllowed } from '@/lib/water-reminders';
import { turnOffWorkoutReminder, turnOnWorkoutReminder } from '@/lib/workout-reminders';

/** Weekdays as `Date.getDay` numbers them, Monday first. */
const week = [1, 2, 3, 4, 5, 6, 0];
// 1 January 2023 was a Sunday.
const dayName = (weekday: number) =>
  new Date(2023, 0, 1 + weekday).toLocaleDateString(undefined, { weekday: 'long' });

/** Where the wheels open before a time has been picked. */
const firstTime = { hour: 18, minute: 0 };

/** Which template each day of the week is for, and when planned days remind. */
export default function ScheduleScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const schedule = useQuery(getSchedule, []);
  const templates = useQuery(listTemplates, []);
  const settings = useSettings();
  const allowed = useRemindersAllowed(db);
  const [timeOpen, setTimeOpen] = useState(false);

  if (!schedule || !templates || !settings) return null;

  const time = parseReminderTime(settings.workout_reminder);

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
      <FormGroup>
        <Pressable
          accessibilityRole="button"
          onPress={() => setTimeOpen(true)}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
          {/* A time only if it can remind: with notifications refused it reads Off, and setting it asks again. */}
          <FormRow label="Reminder" value={time && allowed !== false ? formatReminderTime(time, hour12) : 'Off'} />
        </Pressable>
        <TimeSheet
          visible={timeOpen}
          onClose={() => setTimeOpen(false)}
          title="Reminder"
          time={time ?? firstTime}
          onDone={(picked) => turnOnWorkoutReminder(db, picked)}
          other={time ? { title: 'Turn Off', onPress: () => turnOffWorkoutReminder(db) } : undefined}
        />
      </FormGroup>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.lg },
});
