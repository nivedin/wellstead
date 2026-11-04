import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useConfirm } from '@/components/confirm';
import { Icon } from '@/components/icon';
import { Menu } from '@/components/menu';
import { TemplateCard } from '@/components/template-card';
import { TemplateDeck, type Rect } from '@/components/template-deck';
import { WorkoutHero } from '@/components/workout-hero';
import { spacing, useColors } from '@/constants/theme';
import { deleteFolder, listFolders, listTemplates, type TemplateSummary } from '@/db/templates';
import { useQuery } from '@/db/use-query';
import { getActiveWorkout, startWorkout } from '@/db/workouts';
import { useNow } from '@/lib/use-now';

export default function WorkoutTab() {
  const db = useSQLiteContext();
  const c = useColors();
  const active = useQuery(getActiveWorkout, []);
  const folders = useQuery(listFolders, []);
  const templates = useQuery(listTemplates, []);
  const now = useNow(!!active);
  const [confirm, confirmSheet] = useConfirm();
  const [folderId, setFolderId] = useState<string | null>(null);
  const [card, setCard] = useState<{ template: TemplateSummary; origin: Rect; background: string } | null>(null);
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
  const newTemplate = () =>
    router.push({ pathname: '/template/[id]', params: { id: 'new', ...(folder && { folder: folder.id }) } });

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
                    icon: { ios: 'doc.badge.plus', android: 'note_add' },
                    onPress: newTemplate,
                  },
                  {
                    title: 'New Folder',
                    icon: { ios: 'folder.badge.plus', android: 'create_new_folder' },
                    onPress: () => router.push('/folder'),
                  },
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

      <WorkoutHero active={active ?? null} now={now} onPress={() => start(null)} />

      {templates && (
        <View style={styles.section}>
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
                    <Chip title={f.name} selected more />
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
            onOpen={(template, origin, background) => {
              setCard({ template, origin, background });
              setCardOpen(true);
            }}
            onNew={newTemplate}
          />
        </View>
      )}

      <TemplateCard
        template={card?.template ?? null}
        origin={card?.origin ?? null}
        background={card?.background ?? ''}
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
    </ScrollView>
  );
}

function Chip({
  title,
  selected,
  more,
  onPress,
}: {
  title: string;
  selected: boolean;
  /** Shows an ellipsis: tapping opens the folder's menu. */
  more?: boolean;
  onPress?: () => void;
}) {
  const c = useColors();
  const body = (
    <View style={[styles.chip, { backgroundColor: selected ? c.accentFill : c.surface }]}>
      <Text style={[styles.chipTitle, { color: selected ? c.onAccent : c.text }]} numberOfLines={1}>
        {title}
      </Text>
      {more && <Icon ios="ellipsis" android="more_horiz" size={16} color={c.onAccent} />}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}>
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  headerButton: { padding: 2 },
  section: { gap: spacing.sm },
  sectionTitle: { fontSize: 22, fontWeight: '700', letterSpacing: -0.2 },
  chipsScroll: { marginHorizontal: -spacing.md },
  chips: { paddingHorizontal: spacing.md, gap: spacing.sm },
  chip: {
    height: 34,
    borderRadius: 17,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  chipTitle: { fontSize: 15, fontWeight: '600' },
});
