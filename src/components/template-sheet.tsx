import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { Carry } from '@/components/glide/glide';
import { useToWorkout } from '@/components/glide/to-workout';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { RoundButton, useLines, words } from '@/components/tabs/parts';
import { PrintView } from '@/components/tabs/print';
import { TabSheet } from '@/components/tabs/tab-sheet';
import { useColors } from '@/constants/theme';
import { duplicateTemplate, getTemplatePreview, type TemplateSummary } from '@/db/templates';
import { useDb } from '@/db/use-db';
import { useActiveWorkout, useQuery, useSettings } from '@/db/use-query';
import { startWorkout } from '@/db/workouts';
import { howOf, withoutEquipment } from '@/lib/labels';
import { ofClient } from '@/lib/of-client';
import { openWorkout } from '@/lib/open-workout';
import { formatToDo, hasValues, supersetLabels } from '@/lib/set-format';
import { workoutSize } from '@/lib/today';
import { startAndOpen } from '@/lib/use-begin';

type Props = {
  template: TemplateSummary | null;
  visible: boolean;
  onClose: () => void;
  /** Called once the sheet is gone, so navigation never overlaps it. */
  onClosed: () => void;
  onStart: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  /** A workout is already in progress. */
  startDisabled: boolean;
};

/**
 * A template's sheet, and what opens it. Start begins its workout, or opens the one already running;
 * Edit and Duplicate open the template, or its copy. Each goes once the sheet has gone, so navigation
 * never overlaps it. `shown` is the workout the page under it has the name of: that one's goes on to its own page, and
 * what's `along` does with any.
 */
export function useTemplateSheet(shown?: string, along?: Carry): [open: (template: TemplateSummary) => void, sheet: ReactNode] {
  const db = useDb();
  const active = useActiveWorkout();
  const toWorkout = useToWorkout();
  const [opened, setOpened] = useState<TemplateSummary | null>(null);
  const [visible, setVisible] = useState(false);
  const afterSheet = useRef<(() => void) | undefined>(undefined);

  const close = (then?: () => void) => {
    afterSheet.current = then;
    setVisible(false);
  };
  const start = async ({ id, name }: TemplateSummary) => {
    if (active) return openWorkout(db);
    const { go, round, ...its } = toWorkout.starts(name);
    await startAndOpen(db, (db) => startWorkout(db, id), { go, round, ...(name === shown && its), ...along });
  };
  const duplicate = async (id: string) => {
    const copy = await duplicateTemplate(db, id);
    if (copy) router.push({ pathname: '/template/[id]', params: { id: copy, ...ofClient(db) } });
  };

  const sheet = (
    <TemplateSheet
      template={opened}
      visible={visible}
      onClose={() => close()}
      onClosed={() => {
        const then = afterSheet.current;
        afterSheet.current = undefined;
        setOpened(null);
        then?.();
      }}
      onStart={() => close(() => opened && start(opened))}
      onEdit={() => close(() => opened && router.push({ pathname: '/template/[id]', params: { id: opened.id, ...ofClient(db) } }))}
      onDuplicate={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        close(() => opened && duplicate(opened.id));
      }}
      startDisabled={!!active}
    />
  );
  const open = (template: TemplateSummary) => {
    setOpened(template);
    setVisible(true);
  };
  return [open, sheet];
}

/** What a template contains, with Start, Edit and Duplicate. Its sets read as the workout would start them. */
export function TemplateSheet({
  template,
  visible,
  onClose,
  onClosed,
  onStart,
  onEdit,
  onDuplicate,
  startDisabled,
}: Props) {
  const c = useColors();
  const paper = usePaper();
  const lines = useLines();
  const preview = useQuery(
    (db) => (template ? getTemplatePreview(db, template.id) : Promise.resolve(null)),
    [template?.id],
  );
  const settings = useSettings();
  const exercises = preview?.exercises ?? [];
  const labels = supersetLabels(exercises);
  const sets = exercises.reduce((sum, e) => sum + e.sets.length, 0);

  return (
    <TabSheet
      visible={visible}
      onClose={onClose}
      onClosed={onClosed}
      title={template?.name ?? ''}
      detail={workoutSize(exercises.length, sets, null)}
      footer={
        <View style={styles.actions}>
          <RoundButton icon={{ ios: 'pencil', android: 'edit' }} label="Edit" onPress={onEdit} />
          <View style={styles.start}>
            <GoButton kind="start" title="Start" disabled={startDisabled} onPress={onStart} />
          </View>
          <RoundButton icon={{ ios: 'plus.square.on.square', android: 'content_copy' }} label="Duplicate" onPress={onDuplicate} />
        </View>
      }>
      {exercises.map((e) => {
        // Sets with nothing in them yet, here or last time, are only counted.
        const filled = settings != null && e.sets.some((s) => hasValues(s, e.kind));
        const count = `${e.sets.length} ${e.sets.length === 1 ? 'set' : 'sets'}`;
        return (
          <View key={e.id} accessible style={styles.exercise}>
            <PrintView print={{ of: 'lifter', name: e.name, muscle: e.muscle }} width={LIFTER} style={styles.lifter} />
            <Text style={[words.text, words.strong, { color: paper.ink }]} numberOfLines={lines}>
              {labels.has(e.id) && <Text style={{ color: c.accent, fontWeight: '700' }}>{labels.get(e.id)}  </Text>}
              {withoutEquipment(e.name)}
            </Text>
            <Text style={[words.text, { color: paper.dim }]} numberOfLines={lines}>
              {howOf(e)}
            </Text>
            <Text style={[words.text, { color: paper.dim }]} numberOfLines={3}>
              {filled
                ? e.sets
                    .map((s) => (hasValues(s, e.kind) ? formatToDo(s, e.kind, e.unit ?? settings.unit) : '–'))
                    // Lines break between sets, never inside one.
                    .map((set) => set.replaceAll(' ', '\u00A0'))
                    .join('\u00A0· ')
                : count}
            </Text>
          </View>
        );
      })}
    </TabSheet>
  );
}

const LIFTER = 109;

const styles = StyleSheet.create({
  exercise: { minHeight: 92, paddingTop: 12, paddingRight: 104 },
  lifter: { position: 'absolute', right: -6, top: -2 },
  actions: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6 },
  start: { flex: 1 },
});
