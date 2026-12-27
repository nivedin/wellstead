import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { LinearTransition, useReducedMotion } from 'react-native-reanimated';

import { WeekPlates } from '@/components/bar/week-days';
import { Icon } from '@/components/icon';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { HEADING_SCALE, words } from '@/components/tabs/parts';
import { SHEET_SCALE } from '@/components/sheet';
import { TabSheet } from '@/components/tabs/tab-sheet';
import { hour12 } from '@/components/time-sheet';
import { deleteProtein, proteinByDay } from '@/db/protein';
import type { Settings } from '@/db/settings';
import type { Protein } from '@/db/types';
import { useQuery } from '@/db/use-query';
import { addDays, startOfWeek } from '@/lib/days';
import { fadeOut } from '@/lib/motion';
import { formatReminderTime, parseReminderTime } from '@/lib/reminder-times';
import { useRemindersAllowed } from '@/lib/water-reminders';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** The day it's about, by its name and what was had on it. */
  title: string;
  entries: Protein[];
  today: number;
  settings: Settings;
  onGoal: () => void;
  onTime: () => void;
};

/** What was had on a day, the week so far, and where the goal and the question at night are set. */
export function ProteinSheet({ visible, onClose, title, entries, today, settings, onGoal, onTime }: Props) {
  const db = useSQLiteContext();
  const paper = usePaper();
  const still = useReducedMotion();
  const goal = settings.protein_goal;
  const sum = entries.reduce((all, { grams }) => all + grams, 0);
  const week = useQuery((db) => proteinByDay(db, addDays(startOfWeek(today), 6)), [today], { tables: ['protein'] });
  const allowed = useRemindersAllowed(db);
  const time = goal > 0 && allowed !== false ? parseReminderTime(settings.protein_reminder) : null;

  const setting = (label: string, value: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      onPress={onPress}
      style={({ pressed }) => [styles.setting, { borderTopColor: paper.line }, pressed && styles.pressed]}>
      <Text maxFontSizeMultiplier={SHEET_SCALE} style={[words.text, styles.label, { color: paper.ink }]}>
        {label}
      </Text>
      <Text maxFontSizeMultiplier={SHEET_SCALE} style={[words.text, { color: paper.dim }]}>
        {value}
      </Text>
    </Pressable>
  );

  return (
    <TabSheet
      visible={visible}
      onClose={onClose}
      title={title}
      detail={goal > 0 ? `${sum} of ${goal} g` : `${sum} g`}
      footer={
        <View style={styles.footer}>
          <GoButton kind="done" title="Done" onPress={onClose} />
        </View>
      }>
      <View style={styles.entries}>
        {entries.length === 0 && (
          <Text maxFontSizeMultiplier={SHEET_SCALE} style={[styles.time, styles.none, { color: paper.dim }]}>
            Nothing yet
          </Text>
        )}
        {entries.map(({ id, grams, logged_at }) => {
          const at = new Date(logged_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
          return (
            <Animated.View
              key={id}
              exiting={fadeOut(120)}
              layout={still ? undefined : LinearTransition.duration(220)}
              style={[styles.entry, { borderBottomColor: paper.line }]}>
              <Text maxFontSizeMultiplier={SHEET_SCALE} style={[styles.grams, { color: paper.ink }]}>
                {grams} g
              </Text>
              <Text maxFontSizeMultiplier={SHEET_SCALE} style={[styles.time, { color: paper.dim }]}>
                {at}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Delete ${grams} g, ${at}`}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  deleteProtein(db, id);
                }}
                style={({ pressed }) => [styles.delete, pressed && styles.pressed]}>
                <Icon ios="trash" android="delete" size={19} color={paper.dim} />
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
      {goal > 0 && (
        <>
          <Text accessibilityRole="header" maxFontSizeMultiplier={HEADING_SCALE} style={[styles.heading, { color: paper.ink }]}>
            This Week
          </Text>
          <View style={styles.week}>
            <WeekPlates
              today={today}
              look={(_, i) => {
                const reached = week !== undefined && week[i].grams >= goal;
                return {
                  plate: week && (reached ? 'done' : 'open'),
                  faint: !reached && week?.[i].day !== today,
                  said: reached ? 'Reached' : week?.[i].grams ? `${week[i].grams} g` : '',
                };
              }}
            />
          </View>
        </>
      )}
      <View style={styles.settings}>
        {setting('Daily goal', goal > 0 ? `${goal} g` : 'Off', onGoal)}
        {goal > 0 && setting('Question at night', time ? formatReminderTime(time, hour12) : 'Off', onTime)}
      </View>
    </TabSheet>
  );
}

const styles = StyleSheet.create({
  entries: { paddingTop: 8 },
  entry: { minHeight: 54, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  grams: { flex: 1, fontSize: 20, fontWeight: '600', letterSpacing: -0.2, fontVariant: ['tabular-nums'] },
  time: { fontSize: 17, letterSpacing: -0.2, fontVariant: ['tabular-nums'] },
  none: { paddingVertical: 15 },
  delete: { width: 44, height: 44, marginRight: -12, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.55 },
  heading: { marginTop: 26, fontSize: 21, lineHeight: 27, fontWeight: '700', letterSpacing: -0.42 },
  week: { marginTop: 12, marginHorizontal: -3 },
  settings: { marginTop: 24 },
  setting: {
    minHeight: 50,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  label: { flexShrink: 1 },
  footer: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8 },
});
