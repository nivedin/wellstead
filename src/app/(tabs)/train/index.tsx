import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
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
import { TemplateCard } from '@/components/template-card';
import { TemplateDeck, type Rect } from '@/components/template-deck';
import { WorkoutHero } from '@/components/workout-hero';
import { spacing, useColors } from '@/constants/theme';
import { getSettings } from '@/db/settings';
import { deleteFolder, listFolders, listTemplates, type TemplateSummary } from '@/db/templates';
import { useQuery } from '@/db/use-query';
import { getActiveWorkout, listHistory, startWorkout, type WorkoutSummary } from '@/db/workouts';
import { useNow } from '@/lib/use-now';

type Item = { type: 'title' } | { type: 'month'; title: string } | { type: 'workout'; workout: WorkoutSummary };

export default function WorkoutTab() {
  const db = useSQLiteContext();
  const c = useColors();
  const active = useQuery(getActiveWorkout, []);
  const folders = useQuery(listFolders, []);
  const templates = useQuery(listTemplates, []);
  const history = useQuery(listHistory, []);
  const settings = useQuery(getSettings, []);
  const list = useRef<FlashListRef<Item>>(null);
  const insets = useSafeAreaInsets();
  // Set by "View History" after an import.
  const { show } = useLocalSearchParams<{ show?: 'history' }>();
  const now = useNow(!!active);
  const [confirm, confirmSheet] = useConfirm();
  const { scrolledPast, onLayout, onScroll } = useScrolledPast();
  const pagePadding = useTabPagePadding();
  const [folderId, setFolderId] = useState<string | null>(null);
  const [card, setCard] = useState<{ template: TemplateSummary; origin: Rect; index: number } | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  // Runs once the card has gone, so navigation never overlaps it.
  const afterCard = useRef<(() => void) | undefined>(undefined);

  const closeCard = (then?: () => void) => {
    afterCard.current = then;
    setCardOpen(false);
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
              onLayout={onLayout}
              active={active ?? null}
              now={now}
              onPress={() => start(null)}
              actions={
                <View style={styles.headerRight}>
                  <Menu
                    actions={[
                      {
                        title: 'New Template',
                        icon: { ios: 'doc.badge.plus', android: 'note_add' },
                        onPress: newTemplate,
                      },
                      {
                        title: 'New Folder',
                        icon: { ios: 'folder.badge.plus', android: 'create_new_folder' },
                        onPress: () => router.push('/folder'),
                      },
                      {
                        title: 'Interval Timer',
                        icon: { ios: 'timer', android: 'timer' },
                        onPress: () => router.push('/interval'),
                      },
                    ]}>
                    <View style={styles.headerButton} accessibilityLabel="New">
                      <Icon ios="plus" android="add" color="#FFFFFF" />
                    </View>
                  </Menu>
                  <Pressable hitSlop={8} accessibilityLabel="Weekly Schedule" onPress={() => router.push('/schedule')}>
                    <Icon ios="calendar" android="calendar_month" color="#FFFFFF" />
                  </Pressable>
                  <Pressable hitSlop={8} accessibilityLabel="Settings" onPress={() => router.push('/settings')}>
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
                <TemplateDeck
                  key={folder?.id ?? 'all'}
                  templates={shown}
                  liftedId={card?.template.id ?? null}
                  onOpen={(template, origin, index) => {
                    setCard({ template, origin, index });
                    setCardOpen(true);
                  }}
                  onNew={newTemplate}
                />
              </View>
            )}
          </>
        }
      />

      <TemplateCard
        template={card?.template ?? null}
        origin={card?.origin ?? null}
        index={card?.index ?? 0}
        open={cardOpen}
        onClose={() => closeCard()}
        onClosed={() => {
          const then = afterCard.current;
          afterCard.current = undefined;
          setCard(null);
          then?.();
        }}
        onStart={() => closeCard(() => card && start(card.template.id))}
        onEdit={() =>
          closeCard(() => card && router.push({ pathname: '/template/[id]', params: { id: card.template.id } }))
        }
        startDisabled={!!active}
      />
      {confirmSheet}
      <StatusBarCover scrolledPast={scrolledPast} />
    </>
  );
}

const styles = StyleSheet.create({
  below: { paddingHorizontal: spacing.md },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  headerButton: { padding: 2 },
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
  chipsScroll: { marginHorizontal: -spacing.md },
  chips: { paddingHorizontal: spacing.md, gap: spacing.sm },
});
