import { FlashList } from '@shopify/flash-list';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import type { SearchBarCommands } from 'react-native-screens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { useConfirm } from '@/components/confirm';
import { headerIcon } from '@/components/tap-target';
import { Icon, type IconName } from '@/components/icon';
import { Menu } from '@/components/menu';
import { spacing, useColors } from '@/constants/theme';
import { listExercises, listRecentExercises } from '@/db/exercises';
import { getRecommendedExercises } from '@/db/recommend';
import { equipments, muscles, type Equipment, type Exercise, type Muscle } from '@/db/types';
import { useQuery } from '@/db/use-query';
import { newExercise, resolvePick } from '@/lib/exercise-pick';
import { equipmentLabel, muscleLabel } from '@/lib/labels';
import { fadeIn, fadeOut } from '@/lib/motion';

type Item =
  | { type: 'header'; title: string }
  | { type: 'create'; name: string }
  | { type: 'exercise'; exercise: Exercise; key: string };

const chevron: IconName = { ios: 'chevron.down', android: 'keyboard_arrow_down' };
const RECOMMENDED = 5;

export default function ExercisePicker() {
  const c = useColors();
  const {
    single,
    around = '',
    replacing,
    merging,
    kind,
    search: searchFor,
  } = useLocalSearchParams<{
    single?: string;
    around?: string;
    replacing?: string;
    merging?: string;
    kind?: string;
    search?: string;
  }>();
  // Replacing and merging each take one exercise, at a tap.
  const one = !!single || !!merging;
  const [ask, askSheet] = useConfirm();
  const [search, setSearch] = useState(searchFor ?? '');
  const searchBar = useRef<SearchBarCommands>(null);
  useEffect(() => {
    if (searchFor) searchBar.current?.setText(searchFor);
  }, [searchFor]);
  const [selected, setSelected] = useState<string[]>([]);
  const [muscle, setMuscle] = useState<Muscle | null>(null);
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  // On Android an open search takes the whole header, Add with it.
  const [searchOpen, setSearchOpen] = useState(false);
  const insets = useSafeAreaInsets();
  // The list stays while the next search loads, not blank between letters.
  const exercises = useQuery((db) => listExercises(db, { search, muscle, equipment }), [search, muscle, equipment], {
    tables: ['exercise'],
    keep: true,
  });
  // A merge is into a name the user has in mind: only the list, without the exercise itself.
  const recent = useQuery((db) => (merging ? Promise.resolve([]) : listRecentExercises(db)), [merging]);
  const recommended = useQuery(
    (db) =>
      merging
        ? Promise.resolve([])
        : getRecommendedExercises(db, around ? around.split(',') : [], replacing ?? null, Date.now()),
    [around, replacing, merging],
  );
  // Its sets only read right under an exercise logged the same way.
  const offered = merging ? exercises?.filter((e) => e.id !== merging && e.kind === kind) : exercises;

  // What the workout or template already holds, marked so it isn't added twice by accident.
  const added = new Set(around ? around.split(',') : []);
  const typed = search.trim();
  const filtered = !!typed || !!muscle || !!equipment;
  // The best few that fit the search and filters, above the rest.
  const matching = new Set(offered?.map((e) => e.id));
  const suggested = (recommended ?? []).filter((e) => matching.has(e.id)).slice(0, RECOMMENDED);
  const shown = new Set(suggested.map((e) => e.id));
  const rest = filtered ? (offered ?? []).filter((e) => !shown.has(e.id)) : (offered ?? []);
  const all = rest.map((e): Item => ({ type: 'exercise', exercise: e, key: e.id }));
  const top: Item[] = suggested.length
    ? [
        { type: 'header', title: 'Recommended' },
        ...suggested.map((e): Item => ({ type: 'exercise', exercise: e, key: `recommended:${e.id}` })),
      ]
    : [];
  // A search with no exercise of exactly that name offers to make one, after the matches.
  const create: Item[] =
    typed && !merging && exercises && !exercises.some((e) => e.name.toLowerCase() === typed.toLowerCase())
      ? [{ type: 'create', name: typed }]
      : [];
  // Recommended leads; Recent follows only on the unfiltered list.
  const items: Item[] = !filtered
    ? [
        ...top,
        ...(recent?.length
          ? [
              { type: 'header', title: 'Recent' } as Item,
              ...recent.map((e): Item => ({ type: 'exercise', exercise: e, key: `recent:${e.id}` })),
            ]
          : []),
        ...(top.length || recent?.length ? [{ type: 'header', title: 'All Exercises' } as Item] : []),
        ...all,
      ]
    : top.length && all.length
      ? [...top, { type: 'header', title: 'Other Matches' }, ...all, ...create]
      : [...top, ...all, ...create];

  const addBelow = searchOpen && !one && selected.length > 0;

  const confirm = (ids: string[]) => {
    router.back();
    resolvePick(ids);
  };

  const mergeInto = async (exercise: Exercise) => {
    Keyboard.dismiss();
    if (await ask({ title: `Merge into ${exercise.name}?`, action: 'Merge' })) confirm([exercise.id]);
  };

  /** Saving a new exercise finishes the pick with it, leaving New Exercise and the picker together. */
  const startNew = (name: string) =>
    newExercise({ name, muscle: muscle ?? undefined, equipment: equipment ?? undefined }, (id) => {
      router.dismiss(2);
      resolvePick([...selected, id]);
    });

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen
        options={{
          title: merging ? 'Merge Into' : searchFor ? 'Choose Exercise' : single ? 'Replace Exercise' : 'Add Exercises',
          headerSearchBarOptions: {
            ref: searchBar,
            placeholder: 'Search',
            hideWhenScrolling: false,
            onChangeText: (e) => setSearch(e.nativeEvent.text),
            onOpen: () => setSearchOpen(true),
            onClose: () => setSearchOpen(false),
          },
          headerLeft: () => <Button title="Cancel" variant="plain" size="small" header onPress={() => router.back()} />,
          headerRight: merging
            ? undefined
            : () => (
                <View style={styles.headerRight}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="New Exercise"
                    onPress={() => startNew(typed)}
                    style={one ? headerIcon : styles.plus}>
                    <Icon ios="plus" android="add" color={c.accent} />
                  </Pressable>
                  {!one && (
                    <Button
                      title={selected.length ? `Add (${selected.length})` : 'Add'}
                      size="small"
                      header
                      disabled={selected.length === 0}
                      onPress={() => confirm(selected)}
                    />
                  )}
                </View>
              ),
        }}
      />
      <FlashList
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        // The list is replaced whenever Recent loads or a filter changes; it starts at the top each time.
        maintainVisibleContentPosition={{ disabled: true }}
        ListHeaderComponent={
          <View style={styles.filters}>
            <Menu
              title="Muscle"
              actions={[
                { title: 'All Muscles', selected: !muscle, onPress: () => setMuscle(null) },
                ...muscles.map((m) => ({ title: muscleLabel[m], selected: muscle === m, onPress: () => setMuscle(m) })),
              ]}>
              <Chip title={muscle ? muscleLabel[muscle] : 'Muscle'} selected={!!muscle} icon={chevron} />
            </Menu>
            <Menu
              title="Equipment"
              actions={[
                { title: 'All Equipment', selected: !equipment, onPress: () => setEquipment(null) },
                ...equipments.map((e) => ({
                  title: equipmentLabel[e],
                  selected: equipment === e,
                  onPress: () => setEquipment(e),
                })),
              ]}>
              <Chip title={equipment ? equipmentLabel[equipment] : 'Equipment'} selected={!!equipment} icon={chevron} />
            </Menu>
          </View>
        }
        data={items}
        extraData={selected}
        keyExtractor={(item) => (item.type === 'exercise' ? item.key : item.type === 'header' ? item.title : 'create')}
        getItemType={(item) => item.type}
        renderItem={({ item }) => {
          if (item.type === 'header') {
            return <Text style={[styles.header, { color: c.textSecondary }]}>{item.title}</Text>;
          }
          if (item.type === 'create') {
            return (
              <Pressable
                accessibilityRole="button"
                onPress={() => startNew(item.name)}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
                <Icon ios="plus" android="add" size={20} color={c.accent} />
                <Text style={[styles.name, styles.text, { color: c.accent }]} numberOfLines={1}>
                  Create “{item.name}”
                </Text>
              </Pressable>
            );
          }
          const exercise = item.exercise;
          const index = selected.indexOf(exercise.id);
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={one ? undefined : { selected: index >= 0 }}
              onPress={() => {
                Haptics.selectionAsync();
                if (merging) return mergeInto(exercise);
                if (single) return confirm([exercise.id]);
                setSelected(index >= 0 ? selected.filter((id) => id !== exercise.id) : [...selected, exercise.id]);
              }}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
              <View style={styles.text}>
                <Text style={[styles.name, { color: c.text }]}>{exercise.name}</Text>
                <Text style={[styles.meta, { color: c.textSecondary }]}>
                  {muscleLabel[exercise.muscle]} · {equipmentLabel[exercise.equipment]}
                </Text>
              </View>
              {index >= 0 ? (
                <View style={[styles.order, { backgroundColor: c.accentFill }]}>
                  <Text style={[styles.orderText, { color: c.onAccent }]}>{index + 1}</Text>
                </View>
              ) : (
                added.has(exercise.id) && <Text style={[styles.meta, { color: c.textSecondary }]}>Added</Text>
              )}
            </Pressable>
          );
        }}
        contentContainerStyle={{ paddingBottom: insets.bottom + (addBelow ? ADD_ROOM : 0) }}
        ItemSeparatorComponent={({ leadingItem, trailingItem }: { leadingItem: Item; trailingItem: Item }) =>
          leadingItem.type === 'exercise' && trailingItem?.type === 'exercise' ? (
            <View style={[styles.separator, { backgroundColor: c.separator }]} />
          ) : null
        }
      />
      {addBelow && (
        <Animated.View
          entering={fadeIn(150)}
          exiting={fadeOut(150)}
          style={[styles.addBelow, { bottom: insets.bottom + spacing.md }]}>
          <Button title={`Add (${selected.length})`} onPress={() => confirm(selected)} />
        </Animated.View>
      )}
      {askSheet}
    </View>
  );
}

const ADD_ROOM = 80;

const styles = StyleSheet.create({
  // The plus is a 44pt target, so the 10pt either side of its icon is part of the gap.
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.md - 10 },
  plus: { ...headerIcon, alignItems: 'center' },
  filters: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  header: { fontSize: 15, fontWeight: '600', paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  text: { flex: 1, gap: 2 },
  name: { fontSize: 17 },
  meta: { fontSize: 13 },
  order: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  orderText: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: spacing.md },
  addBelow: { position: 'absolute', left: spacing.md, right: spacing.md },
});
