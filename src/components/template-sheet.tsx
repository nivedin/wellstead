import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Sheet } from '@/components/sheet';
import { spacing, useColors } from '@/constants/theme';
import { getSettings } from '@/db/settings';
import { getTemplatePreview, type TemplateSummary } from '@/db/templates';
import { useQuery } from '@/db/use-query';
import { formatSet, supersetLabels } from '@/lib/set-format';

type Props = {
  template: TemplateSummary | null;
  visible: boolean;
  onClose: () => void;
  /** Called once the sheet is gone, so navigation never overlaps it. */
  onClosed: () => void;
  onStart: () => void;
  onEdit: () => void;
  /** A workout is already in progress. */
  startDisabled: boolean;
};

/** What a template contains, with Start and Edit. */
export function TemplateSheet({ template, visible, onClose, onClosed, onStart, onEdit, startDisabled }: Props) {
  const c = useColors();
  const preview = useQuery(
    (db) => (template ? getTemplatePreview(db, template.id) : Promise.resolve(null)),
    [template?.id],
  );
  const settings = useQuery(getSettings, []);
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
          <Button title="Edit" variant="plain" onPress={onEdit} />
        </View>
      }>
      <View style={styles.list}>
        {preview?.exercises.map((e) => {
          const sets = settings ? e.sets.map((s) => formatSet(s, e.kind, settings.unit)).filter(Boolean) : [];
          return (
            <View key={e.id} style={styles.exercise}>
              <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
                {labels.has(e.id) && <Text style={{ color: c.accent }}>{labels.get(e.id)} </Text>}
                {e.name}
              </Text>
              <Text style={[styles.sets, { color: c.textSecondary }]} numberOfLines={1}>
                {sets.length > 0 ? sets.join('  ·  ') : `${e.sets.length} sets`}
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
});
