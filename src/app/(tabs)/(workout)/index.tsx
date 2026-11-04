import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { Menu } from '@/components/menu';
import { radius, spacing, useColors } from '@/constants/theme';
import { deleteFolder, listFolders, listTemplates, type TemplateSummary } from '@/db/templates';
import type { TemplateFolder } from '@/db/types';
import { useQuery } from '@/db/use-query';
import { getActiveWorkout, startWorkout } from '@/db/workouts';
import { formatDuration } from '@/lib/units';
import { useNow } from '@/lib/use-now';

export default function WorkoutTab() {
  const db = useSQLiteContext();
  const c = useColors();
  const active = useQuery(getActiveWorkout, []);
  const folders = useQuery(listFolders, []);
  const templates = useQuery(listTemplates, []);
  const now = useNow(!!active);

  const start = async (templateId: string | null) => {
    if (active) return router.push('/workout');
    await startWorkout(db, templateId);
    router.push('/workout');
  };

  const groups: { folder: TemplateFolder | null; templates: TemplateSummary[] }[] = [
    { folder: null, templates: (templates ?? []).filter((t) => !t.folder_id) },
    ...(folders ?? []).map((folder) => ({
      folder,
      templates: (templates ?? []).filter((t) => t.folder_id === folder.id),
    })),
  ].filter((g) => g.folder || g.templates.length > 0 || templates?.length === 0);

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <Stack.Screen
        options={{
          title: 'Workout',
          headerRight: () => (
            <View style={styles.headerRight}>
              <Menu
                actions={[
                  {
                    title: 'New Template',
                    icon: 'doc.badge.plus',
                    onPress: () => router.push({ pathname: '/template/[id]', params: { id: 'new' } }),
                  },
                  { title: 'New Folder', icon: 'folder.badge.plus', onPress: () => router.push('/folder') },
                ]}>
                <View style={styles.headerButton} accessibilityLabel="New">
                  <Icon ios="plus" android="add" color={c.accent} />
                </View>
              </Menu>
              <Pressable hitSlop={8} accessibilityLabel="Settings" onPress={() => router.push('/settings')}>
                <Icon ios="gearshape" android="settings" color={c.accent} />
              </Pressable>
            </View>
          ),
        }}
      />

      {active ? (
        <Pressable
          onPress={() => router.push('/workout')}
          style={({ pressed }) => [styles.resume, { backgroundColor: c.accentFill, opacity: pressed ? 0.8 : 1 }]}>
          <Text style={[styles.resumeName, { color: c.onAccent }]} numberOfLines={1}>
            {active.name}
          </Text>
          <Text style={[styles.resumeTime, { color: c.onAccent }]}>
            {formatDuration((now - active.started_at) / 1000)}
          </Text>
        </Pressable>
      ) : (
        <Button title="Start Empty Workout" onPress={() => start(null)} />
      )}

      {groups.map(({ folder, templates }) => (
        <View key={folder?.id ?? 'none'} style={styles.section}>
          {folder ? (
            <Menu
              actions={[
                {
                  title: 'Rename',
                  icon: 'pencil',
                  onPress: () => router.push({ pathname: '/folder', params: { id: folder.id } }),
                },
                {
                  title: 'Delete Folder',
                  icon: 'trash',
                  destructive: true,
                  onPress: () =>
                    Alert.alert(`Delete “${folder.name}”?`, undefined, [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Delete', style: 'destructive', onPress: () => deleteFolder(db, folder.id) },
                    ]),
                },
              ]}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: c.text }]}>{folder.name}</Text>
                <Icon ios="ellipsis" android="more_horiz" size={18} color={c.textSecondary} />
              </View>
            </Menu>
          ) : (
            <Text style={[styles.sectionTitle, styles.sectionHeader, { color: c.text }]}>Templates</Text>
          )}

          {templates.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => router.push({ pathname: '/template/[id]', params: { id: t.id } })}
              style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 }]}>
              <View style={styles.cardText}>
                <Text style={[styles.cardTitle, { color: c.text }]} numberOfLines={1}>
                  {t.name}
                </Text>
                {t.exercise_names && (
                  <Text style={[styles.cardMeta, { color: c.textSecondary }]} numberOfLines={2}>
                    {t.exercise_names}
                  </Text>
                )}
              </View>
              <Button title="Start" variant="tinted" size="small" disabled={!!active} onPress={() => start(t.id)} />
            </Pressable>
          ))}

          {!folder && templates.length === 0 && (
            <Button
              title="New Template"
              variant="tinted"
              onPress={() => router.push({ pathname: '/template/[id]', params: { id: 'new' } })}
            />
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  headerButton: { padding: 2 },
  resume: {
    borderRadius: radius.group,
    borderCurve: 'continuous',
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  resumeName: { flex: 1, fontSize: 17, fontWeight: '600' },
  resumeTime: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  section: { gap: spacing.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  sectionTitle: { fontSize: 20, fontWeight: '700' },
  card: {
    borderRadius: radius.group,
    borderCurve: 'continuous',
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  cardText: { flex: 1, gap: 2 },
  cardTitle: { fontSize: 17, fontWeight: '600' },
  cardMeta: { fontSize: 15 },
});
