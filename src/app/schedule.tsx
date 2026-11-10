import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Platform, ScrollView, StyleSheet } from 'react-native';

import { Button } from '@/components/button';
import { FormGroup, FormRow } from '@/components/form';
import { Menu } from '@/components/menu';
import { spacing, useColors } from '@/constants/theme';
import { getSchedule, setScheduleDay } from '@/db/schedule';
import { listTemplates } from '@/db/templates';
import { useQuery } from '@/db/use-query';

/** Weekdays as `Date.getDay` numbers them, Monday first. */
const week = [1, 2, 3, 4, 5, 6, 0];
// 1 January 2023 was a Sunday.
const dayName = (weekday: number) =>
  new Date(2023, 0, 1 + weekday).toLocaleDateString(undefined, { weekday: 'long' });

/** Which template each day of the week is for. */
export default function ScheduleScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const schedule = useQuery(getSchedule, []);
  const templates = useQuery(listTemplates, []);

  if (!schedule || !templates) return null;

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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl },
});
