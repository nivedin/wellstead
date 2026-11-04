import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Sheet, SheetGroup } from '@/components/sheet';
import { spacing, useColors } from '@/constants/theme';
import { getSettings } from '@/db/settings';
import { getTemplatePreview } from '@/db/templates';
import { useQuery } from '@/db/use-query';
import { formatSet, supersetLabels } from '@/lib/set-format';

type Props = {
  templateId: string | null;
  open: boolean;
  onClose: () => void;
  onClosed: () => void;
  onStart: () => void;
  onEdit: () => void;
  /** A workout is already in progress. */
  startDisabled: boolean;
};

/** What a template contains, with Start and Edit. Starting is always a deliberate second tap. */
export function TemplatePreview({ templateId, open, onClose, onClosed, onStart, onEdit, startDisabled }: Props) {
  const c = useColors();
  const template = useQuery(
    (db) => (templateId ? getTemplatePreview(db, templateId) : Promise.resolve(null)),
    [templateId],
  );
  const settings = useQuery(getSettings, []);
  const labels = supersetLabels(template?.exercises ?? []);

  return (
    <Sheet visible={open && !!template} onClose={onClose} onClosed={onClosed} title={template?.name}>
      {template && settings && template.exercises.length > 0 && (
        <SheetGroup>
          {template.exercises.map((e, i) => {
            const sets = e.sets.map((s) => formatSet(s, e.kind, settings.unit)).filter(Boolean);
            return (
              <View
                key={e.id}
                style={[
                  styles.row,
                  i > 0 && { borderTopColor: c.separator, borderTopWidth: StyleSheet.hairlineWidth },
                ]}>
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
        </SheetGroup>
      )}
      <View style={styles.buttons}>
        <Button title="Start" disabled={startDisabled} onPress={onStart} />
        <Button title="Edit" variant="plain" onPress={onEdit} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, gap: 2 },
  name: { fontSize: 17, fontWeight: '500' },
  sets: { fontSize: 15, fontVariant: ['tabular-nums'] },
  buttons: { gap: spacing.xs },
});
