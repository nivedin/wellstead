import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { ReorderArea, ReorderHandle } from '@/components/reorder';
import { radius, spacing, useColors } from '@/constants/theme';
import { listTemplates, reorderTemplates } from '@/db/templates';
import { useQuery } from '@/db/use-query';

/** The templates of the folder in `?folder=`, or all of them, each held and dragged into place. */
export default function TemplateReorderScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const { folder } = useLocalSearchParams<{ folder?: string }>();
  const templates = useQuery(listTemplates, []);
  // The order as last dropped, shown at once and not when the database has answered.
  const [dropped, setDropped] = useState<string[]>([]);

  if (!templates) return null;

  const place = new Map(dropped.map((id, i) => [id, i]));
  const shown = templates
    .filter((t) => !folder || t.folder_id === folder)
    .sort((a, b) => (place.get(a.id) ?? dropped.length) - (place.get(b.id) ?? dropped.length));

  const move = (id: string, to: number) => {
    const ids = shown.map((t) => t.id).filter((each) => each !== id);
    ids.splice(to, 0, id);
    setDropped(ids);
    reorderTemplates(db, ids);
  };

  return (
    <ReorderArea items={shown.map((t) => ({ id: t.id, title: t.name }))} onMove={move}>
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}>
        <Stack.Screen
          options={{
            headerRight:
              Platform.OS === 'ios'
                ? () => <Button title="Done" size="small" header onPress={() => router.back()} />
                : undefined,
          }}
        />
        {shown.map((t, index) => (
          <ReorderHandle key={t.id} index={index}>
            <View
              accessible
              accessibilityLabel={t.name}
              // Holding and dragging isn't something a screen reader can do.
              accessibilityActions={[
                ...(index > 0 ? [{ name: 'up', label: 'Move Up' }] : []),
                ...(index < shown.length - 1 ? [{ name: 'down', label: 'Move Down' }] : []),
              ]}
              onAccessibilityAction={(e) => move(t.id, e.nativeEvent.actionName === 'up' ? index - 1 : index + 1)}
              style={[styles.row, { backgroundColor: c.surface }]}>
              <Text style={[styles.name, { color: c.accent }]} numberOfLines={1}>
                {t.name}
              </Text>
              <Icon ios="line.3.horizontal" android="drag_handle" color={c.textSecondary} />
            </View>
          </ReorderHandle>
        ))}
      </ScrollView>
    </ReorderArea>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.sm },
  // Sized and coloured as the card each becomes while one is held.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 52,
    paddingHorizontal: spacing.md,
    borderRadius: radius.group,
    borderCurve: 'continuous',
  },
  name: { flex: 1, fontSize: 17, fontWeight: '600' },
});
