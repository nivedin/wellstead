import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { Tick } from '@/components/page/parts';
import { useLines, words } from '@/components/tabs/parts';
import { TabSheet } from '@/components/tabs/tab-sheet';
import { copyTemplates } from '@/db/clients';
import { listTemplates, type TemplateSummary } from '@/db/templates';
import { useDb, useOwnDb } from '@/db/use-db';
import { templateTables, useQuery } from '@/db/use-query';
import { namesWithoutEquipment } from '@/lib/labels';
import { ofClient } from '@/lib/of-client';

/**
 * What gives a client workouts to do besides `theirs`: copies of the trainer's own, or a new one. Without any of the
 * trainer's, that's what opens.
 */
export function useAddWorkouts(theirs: TemplateSummary[] | undefined): [open: () => void, sheet: ReactNode] {
  const own = useOwnDb();
  const db = useDb();
  const paper = usePaper();
  const lines = useLines();
  const templates = useQuery(listTemplates, [], { tables: templateTables, own: true });
  const [visible, setVisible] = useState(false);
  const [ticked, setTicked] = useState<string[]>([]);
  // The names of those they had when it opened, marked so one isn't given twice by accident.
  const [had, setHad] = useState<ReadonlySet<string>>(new Set());
  // What it opens waits till it's gone.
  const after = useRef<(() => void) | undefined>(undefined);

  const create = () => router.push({ pathname: '/template/[id]', params: { id: 'new', ...ofClient(db) } });
  const open = () => {
    if (templates?.length === 0) return create();
    setTicked([]);
    setHad(new Set(theirs?.map((t) => t.name)));
    setVisible(true);
  };
  const close = (then?: () => void) => {
    after.current = then;
    setVisible(false);
  };
  const add = async () => {
    await copyTemplates(own, db, ticked);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    close();
  };

  const sheet = (
    <TabSheet
      visible={visible}
      title="Add Workouts"
      onClose={() => close()}
      onClosed={() => {
        const then = after.current;
        after.current = undefined;
        then?.();
      }}
      footer={
        <View style={styles.foot}>
          <GoButton
            kind="add"
            title={ticked.length > 1 ? `Add ${ticked.length} Workouts` : 'Add Workout'}
            disabled={ticked.length === 0}
            onPress={add}
          />
        </View>
      }>
      <Pressable
        accessibilityRole="button"
        onPress={() => close(create)}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <Icon ios="plus" android="add" size={19} weight="medium" color={paper.dim} />
        <Text style={[words.text, { color: paper.dim }]}>New Template</Text>
      </Pressable>
      {templates?.map(({ id, name, exercise_names }) => {
        const on = ticked.includes(id);
        const holds = [had.has(name) && 'Added', namesWithoutEquipment(exercise_names)].filter(Boolean).join(' · ');
        return (
          <Pressable
            key={id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={holds ? `${name}, ${holds}` : name}
            onPress={() => {
              Haptics.selectionAsync();
              setTicked(on ? ticked.filter((each) => each !== id) : [...ticked, id]);
            }}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <View style={styles.said}>
              <Text numberOfLines={lines} style={[words.text, words.strong, { color: paper.ink }]}>
                {name}
              </Text>
              {holds !== '' && (
                <Text numberOfLines={lines} style={[words.text, { color: paper.dim }]}>
                  {holds}
                </Text>
              )}
            </View>
            <Tick on={on} />
          </Pressable>
        );
      })}
    </TabSheet>
  );
  return [open, sheet];
}

const styles = StyleSheet.create({
  row: { minHeight: 68, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  said: { flex: 1 },
  pressed: { opacity: 0.55 },
  foot: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6 },
});
