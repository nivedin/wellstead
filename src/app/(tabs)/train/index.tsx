import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { useConfirm } from '@/components/confirm';
import { usePaper } from '@/components/one/paper';
import { StatusBarCover, useTabPagePadding } from '@/components/tab-page';
import { HistoryMonth, HistoryRow, HistoryTitle } from '@/components/tabs/history';
import { useTabMenu, type From } from '@/components/tabs/menu';
import { WorkoutTop } from '@/components/tabs/workout-top';
import { useTemplateSheet } from '@/components/template-sheet';
import { workoutActions } from '@/components/workout-menu';
import { deleteFolder } from '@/db/templates';
import type { TemplateFolder } from '@/db/types';
import { useActiveWorkout, useQuery, useSettings, workoutTables } from '@/db/use-query';
import { listHistory, startWorkout } from '@/db/workouts';
import { startOfDay } from '@/lib/days';
import { fitLine } from '@/lib/tabs/fit';
import { historyItems, type HistoryItem } from '@/lib/tabs/history';
import { useBegin } from '@/lib/use-begin';
import { lineOf, useLineUp, type Person } from '@/lib/use-line-up';
import { useNow } from '@/lib/use-now';
import { useTabRoom, useWindowInsets } from '@/lib/window-insets';

const keyOf = (item: HistoryItem) => (item.type === 'workout' ? item.workout.id : item.type === 'month' ? item.key : item.type);

export default function WorkoutTab() {
  const db = useSQLiteContext();
  const paper = usePaper();
  const insets = useWindowInsets();
  const { width } = useWindowDimensions();
  const focused = useIsFocused();
  const active = useActiveWorkout();
  const settings = useSettings();
  // Often enough for the days since each was done to turn at midnight.
  const now = useNow(focused, 60_000);
  const lineUp = useLineUp(startOfDay(now), !focused);
  // Behind the workout in progress this would re-read all of history at every set checked.
  const history = useQuery(listHistory, [], { tables: workoutTables, paused: !focused });
  const list = useRef<FlashListRef<HistoryItem>>(null);
  // Set by "View History" after an import.
  const { show } = useLocalSearchParams<{ show?: 'history' }>();
  const [confirm, confirmSheet] = useConfirm();
  const [covered, setCovered] = useState(false);
  const pagePadding = useTabPagePadding();
  const [openTemplate, templateSheet] = useTemplateSheet();
  const begin = useBegin();

  const { room, onLayout } = useTabRoom();
  const [openMenu, menu] = useTabMenu(room);

  const [folderId, setFolderId] = useState<string | null>(null);
  const folder = lineUp?.folders.find((f) => f.id === folderId) ?? null;
  const people = lineUp && lineOf(lineUp, folder?.id ?? null);

  const items = historyItems(history ?? [], now);
  const hasHistory = items.length > 0;
  useEffect(() => {
    if (show !== 'history' || !hasHistory) return;
    // Clear of the status bar.
    list.current?.scrollToIndex({ index: 0, animated: true, viewOffset: -insets.top });
    router.setParams({ show: undefined });
  }, [show, hasHistory, insets.top]);

  const newTemplate = () =>
    router.push({ pathname: '/template/[id]', params: { id: 'new', ...(folder && { folder: folder.id }) } });
  const start = (templateId: string | null) => {
    if (active) router.push('/workout');
    else begin((db) => startWorkout(db, templateId));
  };
  const open = ({ template }: Person) => (template ? openTemplate(template) : newTemplate());

  const add = (from: From) =>
    openMenu(
      [
        { title: 'New Template', icon: { ios: 'doc.badge.plus', android: 'note_add' }, onPress: newTemplate },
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
        // Two templates and New Template.
        people !== undefined &&
          people.length > 2 && {
            title: 'Reorder Templates',
            icon: { ios: 'arrow.up.arrow.down', android: 'swap_vert' },
            onPress: () => router.push({ pathname: '/template-reorder', params: folder ? { folder: folder.id } : {} }),
          },
        { title: 'Interval Timer', icon: { ios: 'timer', android: 'timer' }, onPress: () => router.push('/interval') },
      ],
      from,
    );

  const changeFolder = ({ id, name }: TemplateFolder, from: From) =>
    openMenu(
      [
        {
          title: 'Rename',
          icon: { ios: 'pencil', android: 'edit' },
          onPress: () => router.push({ pathname: '/folder', params: { id } }),
        },
        {
          title: 'Delete Folder',
          icon: { ios: 'trash', android: 'delete' },
          destructive: true,
          onPress: async () => {
            if (!(await confirm({ title: `Delete “${name}”?`, action: 'Delete Folder' }))) return;
            setFolderId(null);
            deleteFolder(db, id);
          },
        },
      ],
      from,
      'left',
    );

  return (
    <View style={[styles.page, { backgroundColor: paper.page }]} onLayout={onLayout}>
      <FlashList
        ref={list}
        scrollEventThrottle={16}
        onScroll={(e) => setCovered(e.nativeEvent.contentOffset.y > 4)}
        contentContainerStyle={{ paddingBottom: pagePadding }}
        data={items}
        getItemType={(item) => item.type}
        keyExtractor={keyOf}
        renderItem={({ item }) => {
          if (item.type === 'title') return <HistoryTitle />;
          if (item.type === 'month') return <HistoryMonth title={item.title} count={item.count} />;
          return settings ? (
            <HistoryRow
              workout={item.workout}
              unit={settings.unit}
              onMenu={({ id }, from) => openMenu(workoutActions({ db, workoutId: id, canCopy: active === null, confirm }), from)}
            />
          ) : null;
        }}
        ListHeaderComponent={
          <WorkoutTop
            people={people}
            folders={lineUp?.folders ?? []}
            folder={folder?.id ?? null}
            onFolder={setFolderId}
            onFolderMenu={changeFolder}
            fit={fitLine(width, room, insets.top)}
            width={width}
            top={insets.top}
            running={!!active}
            onAdd={add}
            onSchedule={() => router.push('/schedule')}
            onSettings={() => router.push('/settings')}
            onStart={({ template }) => (template ? start(template.id) : newTemplate())}
            onOpen={open}
            onEmpty={() => start(null)}
            onLined={() => list.current?.scrollToOffset({ offset: 0, animated: true })}
          />
        }
      />

      <StatusBarCover shown={covered} />
      {templateSheet}
      {confirmSheet}
      {menu}
    </View>
  );
}

const styles = StyleSheet.create({ page: { flex: 1 } });
