import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Sheet } from '@/components/sheet';
import { spacing, useColors } from '@/constants/theme';
import { getTemplatePreview, type TemplateSummary } from '@/db/templates';
import { useQuery, useSettings } from '@/db/use-query';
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
