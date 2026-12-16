import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Sheet } from '@/components/sheet';
import { spacing, useColors } from '@/constants/theme';
import { duplicateTemplate, getTemplatePreview, type TemplateSummary } from '@/db/templates';
import { useActiveWorkout, useQuery, useSettings } from '@/db/use-query';
import { startWorkout } from '@/db/workouts';
import { formatSet, hasValues, supersetLabels } from '@/lib/set-format';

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
 * never overlaps it.
 */
export function useTemplateSheet(): [open: (template: TemplateSummary) => void, sheet: ReactNode] {
  const db = useSQLiteContext();
  const active = useActiveWorkout();
  const [opened, setOpened] = useState<TemplateSummary | null>(null);
  const [visible, setVisible] = useState(false);
  const afterSheet = useRef<(() => void) | undefined>(undefined);

  const close = (then?: () => void) => {
    afterSheet.current = then;
    setVisible(false);
  };
  const start = async (id: string) => {
    if (!active) await startWorkout(db, id);
    router.push('/workout');
  };
  const duplicate = async (id: string) => {
    const copy = await duplicateTemplate(db, id);
    if (copy) router.push({ pathname: '/template/[id]', params: { id: copy } });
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
      onStart={() => close(() => opened && start(opened.id))}
      onEdit={() => close(() => opened && router.push({ pathname: '/template/[id]', params: { id: opened.id } }))}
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
  const preview = useQuery(
    (db) => (template ? getTemplatePreview(db, template.id) : Promise.resolve(null)),
    [template?.id],
  );
  const settings = useSettings();
  const labels = supersetLabels(preview?.exercises ?? []);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      onClosed={onClosed}
      title={template?.name ?? ''}
      footer={
        <View style={styles.actions}>
          <Button title="Start" disabled={startDisabled} onPress={onStart} />
          <View style={styles.pair}>
            <Button title="Edit" variant="plain" onPress={onEdit} style={styles.half} />
            <Button title="Duplicate" variant="plain" onPress={onDuplicate} style={styles.half} />
          </View>
        </View>
      }>
      <View style={styles.list}>
        {preview?.exercises.map((e) => {
          // Sets with nothing in them yet, here or last time, are only counted.
          const filled = settings != null && e.sets.some((s) => hasValues(s, e.kind));
          const count = `${e.sets.length} ${e.sets.length === 1 ? 'set' : 'sets'}`;
          return (
            <View key={e.id} style={styles.exercise}>
              <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
                {labels.has(e.id) && <Text style={{ color: c.accent }}>{labels.get(e.id)} </Text>}
                {e.name}
              </Text>
              <Text style={[styles.sets, { color: c.textSecondary }]} numberOfLines={1}>
                {filled
                  ? e.sets
                      .map((s) => (hasValues(s, e.kind) ? formatSet(s, e.kind, e.unit ?? settings.unit) : '–'))
                      .join('  ·  ')
                  : count}
              </Text>
            </View>
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md, paddingHorizontal: spacing.xs },
  exercise: { gap: 2 },
  name: { fontSize: 17 },
  sets: { fontSize: 15, fontVariant: ['tabular-nums'] },
  actions: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: spacing.xs },
  pair: { flexDirection: 'row', gap: spacing.xs },
  half: { flex: 1 },
});
