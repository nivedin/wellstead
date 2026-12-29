import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet } from 'react-native';

import { FormDay, FormGroup } from '@/components/form';
import { Menu } from '@/components/menu';
import { Page, PageHeading, PageScroll } from '@/components/page/page';
import { dayName, ReminderRows } from '@/components/reminder-rows';
import { getSchedule, setScheduleDay } from '@/db/schedule';
import { listTemplates } from '@/db/templates';
import { useQuery, useSettings } from '@/db/use-query';

/** Weekdays as `Date.getDay` numbers them, Monday first. */
const week = [1, 2, 3, 4, 5, 6, 0];

/** Which template each day of the week is for, and when the reminders come. */
export default function ScheduleScreen() {
  const db = useSQLiteContext();
  const schedule = useQuery(getSchedule, []);
  const templates = useQuery(listTemplates, []);
  const settings = useSettings();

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
              <ReminderRows settings={settings} />
            </FormGroup>
          </>
        )}
      </PageScroll>
    </Page>
  );
}

const styles = StyleSheet.create({
  week: { marginTop: 14 },
});
