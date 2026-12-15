import { FlashList, type FlashListRef } from '@shopify/flash-list';
import * as Haptics from 'expo-haptics';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chip } from '@/components/chip';
import { useConfirm } from '@/components/confirm';
import { StatusBarCover, useScrolledPast, useTabPagePadding } from '@/components/gradient-header';
import { HistoryCard } from '@/components/history-card';
import { Icon } from '@/components/icon';
import { Menu } from '@/components/menu';
import { tapTarget } from '@/components/tap-target';
import { TemplateRail } from '@/components/template-rail';
import { TemplateSheet } from '@/components/template-sheet';
import { WorkoutHero } from '@/components/workout-hero';
import { spacing, useColors } from '@/constants/theme';
import { deleteFolder, duplicateTemplate, listFolders, listTemplates, type TemplateSummary } from '@/db/templates';
import { useActiveWorkout, useQuery, useSettings, workoutTables } from '@/db/use-query';
import { listHistory, startWorkout, type WorkoutSummary } from '@/db/workouts';

type Item = { type: 'title' } | { type: 'month'; title: string } | { type: 'workout'; workout: WorkoutSummary };

export default function WorkoutTab() {
  const db = useSQLiteContext();
  const c = useColors();
  const active = useActiveWorkout();
  const folders = useQuery(listFolders, []);
  const templates = useQuery(listTemplates, []);
  // Behind the workout in progress this would re-read all of history at every set checked.
  const history = useQuery(listHistory, [], { tables: workoutTables, paused: !useIsFocused() });
  const settings = useSettings();
  const list = useRef<FlashListRef<Item>>(null);
  const insets = useSafeAreaInsets();
  // Set by "View History" after an import.
  const { show } = useLocalSearchParams<{ show?: 'history' }>();
  const [confirm, confirmSheet] = useConfirm();
  const { covered, scrolledPast, onLayout, onPillLayout, onScroll } = useScrolledPast();
  const pagePadding = useTabPagePadding();
  const [folderId, setFolderId] = useState<string | null>(null);
  const [opened, setOpened] = useState<TemplateSummary | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Runs once the sheet has gone, so navigation never overlaps it.
  const afterSheet = useRef<(() => void) | undefined>(undefined);

  const closeSheet = (then?: () => void) => {
    afterSheet.current = then;
    setSheetOpen(false);
  };

  const start = async (templateId: string | null) => {
    if (active) return router.push('/workout');
    await startWorkout(db, templateId);
    router.push('/workout');
  };

  const folder = folders?.find((f) => f.id === folderId) ?? null;
  const shown = (templates ?? []).filter((t) => !folder || t.folder_id === folder.id);
  // History follows the templates: workouts grouped by month, newest first.
  const items: Item[] = history?.length ? [{ type: 'title' }] : [];
  let month = '';
  for (const workout of history ?? []) {
    const title = new Date(workout.started_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    if (title !== month) items.push({ type: 'month', title: (month = title) });
    items.push({ type: 'workout', workout });
  }

  const hasHistory = items.length > 0;
  useEffect(() => {
    if (show !== 'history' || !hasHistory) return;
    // Clear of the status bar.
    list.current?.scrollToIndex({ index: 0, animated: true, viewOffset: -insets.top });
    router.setParams({ show: undefined });
  }, [show, hasHistory, insets.top]);

  const newTemplate = () =>
    router.push({ pathname: '/template/[id]', params: { id: 'new', ...(folder && { folder: folder.id }) } });

  const duplicate = async (templateId: string) => {
    const copy = await duplicateTemplate(db, templateId);
    if (copy) router.push({ pathname: '/template/[id]', params: { id: copy } });
  };

  return (
    <>
      <FlashList
        ref={list}
        scrollEventThrottle={16}
        onScroll={onScroll}
        contentContainerStyle={{ paddingBottom: pagePadding }}
        data={items}
        getItemType={(item) => item.type}
        keyExtractor={(item) =>
          item.type === 'workout' ? item.workout.id : item.type === 'month' ? item.title : item.type
        }
        renderItem={({ item }) => {
          if (item.type === 'title') {
            return <Text style={[styles.sectionTitle, styles.historyTitle, { color: c.text }]}>History</Text>;
          }
          if (item.type === 'month') {
            return <Text style={[styles.month, { color: c.textSecondary }]}>{item.title}</Text>;
          }
          return settings ? (
            <HistoryCard workout={item.workout} unit={settings.unit} canCopy={active === null} />
          ) : null;
        }}
        ListHeaderComponent={
          <>
            <WorkoutHero
              scrolledPast={scrolledPast}
              onLayout={onLayout}
              onPillLayout={onPillLayout}
              active={!!active}
              onPress={() => start(null)}
              actions={
                <View style={styles.headerRight}>
                  <Menu
                    label="New"
                    actions={[
                      {
                        title: 'New Template',
                        icon: { ios: 'doc.badge.plus', android: 'note_add' },
                        onPress: newTemplate,
                      },
                      {
                        title: 'Build My Program',
                        icon: { ios: 'sparkles', android: 'auto_awesome' },
                        onPress: () => router.push('/program'),
                      },
                      {
                        title: 'Paste a Program',
                        icon: { ios: 'doc.on.clipboard', android: 'content_paste' },
                        onPress: () => router.push('/paste'),
                      },
                      {
                        title: 'New Folder',
                        icon: { ios: 'folder.badge.plus', android: 'create_new_folder' },
                        onPress: () => router.push('/folder'),
                      },
                      shown.length > 1 && {
                        title: 'Reorder Templates',
                        icon: { ios: 'arrow.up.arrow.down', android: 'swap_vert' },
                        onPress: () =>
                          router.push({ pathname: '/template-reorder', params: folder ? { folder: folder.id } : {} }),
                      },
                      {
                        title: 'Interval Timer',
                        icon: { ios: 'timer', android: 'timer' },
                        onPress: () => router.push('/interval'),
                      },
                    ]}>
                    <View style={styles.headerButton}>
                      <Icon ios="plus" android="add" color="#FFFFFF" />
                    </View>
                  </Menu>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Weekly Schedule"
                    onPress={() => router.push('/schedule')}
                    style={styles.headerButton}>
                    <Icon ios="calendar" android="calendar_month" color="#FFFFFF" />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Settings"
                    onPress={() => router.push('/settings')}
                    style={styles.headerButton}>
                    <Icon ios="gearshape" android="settings" color="#FFFFFF" />
                  </Pressable>
                </View>
              }
            />

            {templates && (
              <View style={[styles.section, styles.below]}>
                <Text style={[styles.sectionTitle, { color: c.text }]}>Templates</Text>
                {folders && folders.length > 0 && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.chipsScroll}
                    contentContainerStyle={styles.chips}>
                    <Chip title="All" selected={!folder} onPress={() => setFolderId(null)} />
                    {folders.map((f) =>
                      f.id === folder?.id ? (
                        <Menu
                          key={f.id}
                          title={f.name}
                          actions={[
                            {
                              title: 'Rename',
                              icon: { ios: 'pencil', android: 'edit' },
                              onPress: () => router.push({ pathname: '/folder', params: { id: f.id } }),
                            },
                            {
                              title: 'Delete Folder',
                              icon: { ios: 'trash', android: 'delete' },
                              destructive: true,
                              onPress: async () => {
                                if (await confirm({ title: `Delete “${f.name}”?`, action: 'Delete Folder' })) {
                                  setFolderId(null);
                                  deleteFolder(db, f.id);
                                }
                              },
                            },
                          ]}>
                          <Chip title={f.name} selected icon={{ ios: 'ellipsis', android: 'more_horiz' }} />
                        </Menu>
                      ) : (
                        <Chip key={f.id} title={f.name} selected={false} onPress={() => setFolderId(f.id)} />
                      ),
                    )}
                  </ScrollView>
                )}
                <TemplateRail
                  key={folder?.id ?? 'all'}
                  templates={shown}
                  onOpen={(template) => {
                    setOpened(template);
                    setSheetOpen(true);
                  }}
                  onNew={newTemplate}
                />
              </View>
            )}
          </>
        }
      />

      <TemplateSheet
        template={opened}
        visible={sheetOpen}
        onClose={() => closeSheet()}
        onClosed={() => {
          const then = afterSheet.current;
          afterSheet.current = undefined;
          setOpened(null);
          then?.();
        }}
        onStart={() => closeSheet(() => opened && start(opened.id))}
        onEdit={() => closeSheet(() => opened && router.push({ pathname: '/template/[id]', params: { id: opened.id } }))}
        onDuplicate={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          closeSheet(() => opened && duplicate(opened.id));
        }}
        startDisabled={!!active}
      />
      {confirmSheet}
      <StatusBarCover shown={covered} />
    </>
  );
}

const styles = StyleSheet.create({
  below: { paddingHorizontal: spacing.md },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  headerButton: tapTarget(22),
  section: { gap: spacing.sm },
  sectionTitle: { fontSize: 22, fontWeight: '700', letterSpacing: -0.2 },
  historyTitle: { marginTop: spacing.lg, marginHorizontal: spacing.md },
  month: {
    fontSize: 15,
    fontWeight: '600',
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    marginHorizontal: spacing.md,
  },
  // 12 from the title, like the rail below it.
  chipsScroll: { marginHorizontal: -spacing.md, marginTop: spacing.xs },
  chips: { paddingHorizontal: spacing.md, gap: spacing.sm },
});
