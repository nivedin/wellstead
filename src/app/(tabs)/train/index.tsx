import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { router, useIsFocused, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';

import { useConfirm } from '@/components/confirm';
import { GlidePage } from '@/components/glide/glide';
import { useToWorkout } from '@/components/glide/to-workout';
import { usePaper } from '@/components/one/paper';
import { StatusBarCover, useTabPagePadding } from '@/components/tab-page';
import { useAtHand } from '@/components/tabs/close-up';
import { HistoryMonth, HistoryRow, HistoryTitle } from '@/components/tabs/history';
import { useTabMenu, type From } from '@/components/tabs/menu';
import { useWorkoutNames } from '@/components/tabs/workout-names';
import { WorkoutTop } from '@/components/tabs/workout-top';
import { useTemplateSheet } from '@/components/template-sheet';
import { useWorkoutShown } from '@/components/workout-bar';
import { workoutActions } from '@/components/workout-menu';
import { deleteFolder, type TemplateSummary } from '@/db/templates';
import type { TemplateFolder } from '@/db/types';
import { useDb } from '@/db/use-db';
import { useQuery, useSettings, workoutTables } from '@/db/use-query';
import { listHistory, startWorkout } from '@/db/workouts';
import { startOfDay } from '@/lib/days';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { ofClient } from '@/lib/of-client';
import { openWorkout } from '@/lib/open-workout';
import { useShownWorkout } from '@/lib/starting';
import { fitStand } from '@/lib/tabs/fit';
import { frontOf, type Front } from '@/lib/tabs/front';
import { historyItems, type HistoryItem } from '@/lib/tabs/history';
import { useBegin } from '@/lib/use-begin';
import { useNow } from '@/lib/use-now';
import { offersIn, useOffers } from '@/lib/use-offers';
import { useTabRoom, useWindowInsets } from '@/lib/window-insets';

const keyOf = (item: HistoryItem) => (item.type === 'workout' ? item.workout.id : item.type === 'month' ? item.key : item.type);

export default function WorkoutTab() {
  const db = useDb();
  const paper = usePaper();
  const insets = useWindowInsets();
  const { width, fontScale } = useWindowDimensions();
  const focused = useIsFocused();
  const active = useShownWorkout();
  const settings = useSettings();
  // Often enough for the days since each was done to turn at midnight.
  const now = useNow(focused, 60_000);
  const all = useOffers(now, startOfDay(now), !focused);
  // Behind the workout in progress this would re-read all of history at every set checked.
  const history = useQuery(listHistory, [], { tables: workoutTables, paused: !focused });
  const list = useRef<FlashListRef<HistoryItem>>(null);
  // Set by "View History" after an import.
  const { show } = useLocalSearchParams<{ show?: 'history' }>();
  const [confirm, confirmSheet] = useConfirm();
  const pagePadding = useTabPagePadding();
  const begin = useBegin();
  const toWorkout = useToWorkout();

  const { page, room, onLayout } = useTabRoom();
  const [openMenu, menu] = useTabMenu(room);
  const fit = fitStand(width, room, insets.top, Math.min(MAX_TEXT_SCALE, fontScale), page);
  // The body waits for the first time the tab's opened, then stays.
  const [opened, setOpened] = useState(focused);
  if (focused && !opened) setOpened(true);

  // The status bar's cover once anything scrolls under it; and once the first screen's button has gone, the workout in
  // progress floats over the page.
  const [offset, setOffset] = useState<0 | 1 | 2>(0);
  const gone = fit.names + 110;
  const inView = focused && offset < 2;
  useWorkoutShown(inView && !!active && all !== undefined);

  const [folderId, setFolderId] = useState<string | null>(null);
  const folder = all?.folders.find((f) => f.id === folderId) ?? null;
  const offers = all && offersIn(all, folder?.id ?? null);
  const [held, setHeld] = useState<Front | null>(null);
  const front =
    all && offers
      ? frontOf(held, {
          of: `${folder?.id ?? 'all'} ${all.occasion}`,
          ids: offers.map(({ template }) => template?.id ?? null),
          planned: all.planned,
        })
      : held;
  if (front !== held) setHeld(front);
  const at = front?.at ?? 0;
  const choose = (i: number) => setHeld((was) => was && { ...was, at: i, own: true, making: false });
  useAtHand((focused && !active && offers?.[at]?.near) || null);

  const items = historyItems(history ?? [], now);
  const hasHistory = items.length > 0;
  useEffect(() => {
    if (show !== 'history' || !hasHistory) return;
    // Clear of the status bar.
    list.current?.scrollToIndex({ index: 0, animated: true, viewOffset: -insets.top });
    router.setParams({ show: undefined });
  }, [show, hasHistory, insets.top]);

  /** Opens a page a template's made on, which is in front once it's there. */
  const make = (page: Href) => {
    setHeld((was) => was && { ...was, making: true });
    router.push(page);
  };
  const newTemplate = () =>
    make({ pathname: '/template/[id]', params: { id: 'new', ...(folder && { folder: folder.id }), ...ofClient(db) } });
  const template = offers?.[at]?.template;
  const [openTemplate, templateSheet] = useTemplateSheet(template?.name);
  const start = (from: TemplateSummary | null) => {
    if (active) openWorkout(db, toWorkout.resumes({ name: active.name, startedAt: active.started_at }));
    else begin((db) => startWorkout(db, from?.id ?? null), from ? toWorkout.starts(from.name) : toWorkout.empties());
  };
  const [openNames, namesSheet] = useWorkoutNames({
    title: folder?.name ?? 'Workouts',
    offers: offers ?? [],
    front: at,
    onFront: choose,
    onNew: newTemplate,
  });

  const add = (from: From) =>
    openMenu(
      [
        { title: 'New Template', icon: { ios: 'doc.badge.plus', android: 'note_add' }, onPress: newTemplate },
        {
          title: 'Build My Program',
          icon: { ios: 'sparkles', android: 'auto_awesome' },
          onPress: () => make('/program'),
        },
        {
          title: 'From a Photo',
          icon: { ios: 'camera', android: 'photo_camera' },
          onPress: () => make('/photo'),
        },
        {
          title: 'Paste a Program',
          icon: { ios: 'doc.on.clipboard', android: 'content_paste' },
          onPress: () => make('/paste'),
        },
        {
          title: 'New Folder',
          icon: { ios: 'folder.badge.plus', android: 'create_new_folder' },
          onPress: () => router.push('/folder'),
        },
        // Two templates and New Template.
        offers !== undefined &&
          offers.length > 2 && {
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
    <GlidePage ready={offers !== undefined} style={[styles.page, { backgroundColor: paper.page }]} onLayout={onLayout}>
      <FlashList
        ref={list}
        scrollEventThrottle={16}
        onScroll={({ nativeEvent: { contentOffset } }) => setOffset(contentOffset.y > gone ? 2 : contentOffset.y > 4 ? 1 : 0)}
        contentContainerStyle={{ paddingBottom: pagePadding }}
        data={items}
        getItemType={(item) => item.type}
        keyExtractor={keyOf}
        renderItem={({ item }) => {
          if (item.type === 'title') return <HistoryTitle />;
          if (item.type === 'month') return <HistoryMonth title={item.title} count={item.count} first={item.first} />;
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
            offers={offers}
            of={front?.of ?? ''}
            front={at}
            onFront={choose}
            onNames={all && all.offers.length > 1 ? openNames : null}
            folders={all?.folders ?? []}
            folder={folder?.id ?? null}
            onFolder={setFolderId}
            onFolderMenu={changeFolder}
            fit={fit}
            width={width}
            top={insets.top}
            opened={opened}
            running={active ?? null}
            inView={inView}
            onAdd={add}
            onSchedule={() => router.push('/schedule')}
            onStart={() => (template || active ? start(template ?? null) : newTemplate())}
            onOpen={() => (template ? openTemplate(template) : newTemplate())}
            onEmpty={() => start(null)}
          />
        }
      />

      <StatusBarCover shown={offset > 0} />
      {templateSheet}
      {namesSheet}
      {confirmSheet}
      {menu}
    </GlidePage>
  );
}

const styles = StyleSheet.create({ page: { flex: 1 } });
