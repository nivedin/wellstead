import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { FormDay, FormGroup, FormRow } from '@/components/form';
import { Menu } from '@/components/menu';
import { Page, PageHeading, PageScroll } from '@/components/page/page';
import { hour12, TimeSheet } from '@/components/time-sheet';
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
  const schedule = useQuery(getSchedule, []);
  const templates = useQuery(listTemplates, []);
  const settings = useSettings();
  const allowed = useRemindersAllowed(db);
  const [open, setOpen] = useState<TrainingReminder | null>(null);

  return (
    <Page over leave="close" title="Weekly Schedule">
      <PageScroll>
        <PageHeading title="Weekly Schedule" />
        {schedule && templates && settings && (
          <>
            <FormGroup style={styles.week}>
              {week.map((weekday) => {
                const planned = templates.find((t) => t.id === schedule.get(weekday));
                return (
                  <Menu
                    key={weekday}
                    fill
                    title={dayName(weekday)}
                    label={`${dayName(weekday)}, ${planned?.name ?? 'Rest'}`}
                    actions={[
                      { title: 'Rest', selected: !planned, onPress: () => setScheduleDay(db, weekday, null) },
                      ...templates.map((t) => ({
                        title: t.name,
                        selected: t.id === planned?.id,
                        onPress: () => setScheduleDay(db, weekday, t.id),
                      })),
                    ]}>
                    <FormDay day={dayName(weekday)} workout={planned?.name} chooses />
                  </Menu>
                );
              })}
            </FormGroup>
            <FormGroup title="Reminders">
              {reminders.map(({ setting, label, day }) => {
                const time = parseReminderTime(settings[setting]);
                // A time only if it can remind: with notifications refused it reads Off, and setting it asks again.
                const on = time && allowed !== false ? time : null;
                return (
                  <FormRow
                    key={setting}
                    label={label}
                    value={on ? [day, formatReminderTime(on, hour12)].filter(Boolean).join(' ') : 'Off'}
                    onPress={() => setOpen(setting)}
                  />
                );
              })}
            </FormGroup>
          </>
        )}
      </PageScroll>
      {settings &&
        reminders.map(({ setting, label, first }) => {
          const time = parseReminderTime(settings[setting]);
          return (
            <TimeSheet
              key={setting}
              visible={open === setting}
              onClose={() => setOpen(null)}
              title={label}
              time={time ?? first}
              onDone={(picked) => turnOnReminder(db, setting, picked)}
              other={
                time && allowed !== false ? { title: 'Turn Off', onPress: () => turnOffReminder(db, setting) } : undefined
              }
            />
          );
        })}
    </Page>
  );
}

const styles = StyleSheet.create({
  week: { marginTop: 14 },
});
