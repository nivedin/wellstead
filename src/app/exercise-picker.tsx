import { FlashList, type FlashListRef } from '@shopify/flash-list';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';

import { useConfirm } from '@/components/confirm';
import { ChooseRow, CreateRow } from '@/components/exercise/choose-row';
import { Icon } from '@/components/icon';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { BarButton, Page, usePage } from '@/components/page/page';
import { SearchField } from '@/components/page/search-field';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { findExerciseByName, listExercises, listRecentExercises } from '@/db/exercises';
import { getRecommendedExercises } from '@/db/recommend';
import { equipments, muscles, type Equipment, type Exercise, type Muscle } from '@/db/types';
import { useDb } from '@/db/use-db';
import { useQuery } from '@/db/use-query';
import { newExercise, resolvePick } from '@/lib/exercise-pick';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { equipmentLabel, muscleLabel } from '@/lib/labels';

type Item =
  | { type: 'title'; title: string }
  | { type: 'create'; name: string }
  | { type: 'exercise'; exercise: Exercise; key: string };

const titled = (title: string): Item => ({ type: 'title', title });
const RECOMMENDED = 5;
/** Recent and Recommended are there to help: when they can't be read, there's still the list. */
const without = (error: unknown): Exercise[] => {
  console.error(error);
  return [];
};

/** Exercises to add, or one to put in another's place, to merge into, or to be what a name stands for. */
export default function ExercisePicker() {
  const db = useDb();
  const {
    single,
    around = '',
    replacing,
    merging,
    kind,
    search: searchFor = '',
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
  const [search, setSearch] = useState(searchFor);
  const [chosen, setChosen] = useState<string[]>([]);
  const [muscle, setMuscle] = useState<Muscle | null>(null);
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  // The list stays while the next search loads, not blank between letters.
  const exercises = useQuery((db) => listExercises(db, { search, muscle, equipment }), [search, muscle, equipment], {
    tables: ['exercise'],
    keep: true,
  });
  // A merge is into a name the user has in mind: only the list, without the exercise itself.
  const recent = useQuery((db) => (merging ? Promise.resolve([]) : listRecentExercises(db).catch(without)), [merging]);
  const recommended = useQuery(
    (db) =>
      merging
        ? Promise.resolve([])
        : getRecommendedExercises(db, around ? around.split(',') : [], replacing ?? null, Date.now()).catch(without),
    [around, replacing, merging],
  );
  // Its sets only read right under an exercise logged the same way.
  const offered = merging ? exercises?.filter((e) => e.id !== merging && e.kind === kind) : exercises;

  const typed = search.trim();
  const filtered = !!typed || !!muscle || !!equipment;
  // The best few that fit the search and filters, above the rest.
  const matching = new Set(offered?.map((e) => e.id));
  const suggested = (recommended ?? []).filter((e) => matching.has(e.id)).slice(0, RECOMMENDED);
  const shown = new Set(suggested.map((e) => e.id));
  const rest = filtered ? (offered ?? []).filter((e) => !shown.has(e.id)) : (offered ?? []);
  const rows = (of: Exercise[], under: string) =>
    of.map((e): Item => ({ type: 'exercise', exercise: e, key: `${under}:${e.id}` }));
  const top = suggested.length ? [titled('Recommended'), ...rows(suggested, 'recommended')] : [];
  // A search no exercise has for its name offers to make one, after the matches: not one that only the filters hide.
  const taken = useQuery((db) => (typed ? findExerciseByName(db, typed) : Promise.resolve(null)), [typed], {
    tables: ['exercise'],
    keep: true,
  });
  const create: Item[] = typed && !merging && exercises && taken === null ? [{ type: 'create', name: typed }] : [];
  const all = rows(rest, 'all');
  const loaded = offered && recent && recommended;
  // Recommended leads; Recent follows only on the unfiltered list.
  const items: Item[] = !loaded
    ? []
    : !filtered
      ? [
          ...top,
          ...(recent.length ? [titled('Recent'), ...rows(recent, 'recent')] : []),
          ...(top.length || recent.length ? [titled('All Exercises')] : []),
          ...all,
        ]
      : [...top, ...(top.length && all.length ? [titled('Other Matches')] : []), ...all, ...create];

  const confirm = (ids: string[]) => {
    router.back();
    resolvePick(ids);
  };

  /** Saving a new exercise finishes the pick with it, leaving New Exercise and the picker together. */
  const startNew = (name: string) =>
    newExercise(db, { name, muscle: muscle ?? undefined, equipment: equipment ?? undefined }, (id) => {
      router.dismiss(2);
      resolvePick([...chosen, id]);
    });

  const choose = async (exercise: Exercise) => {
    Haptics.selectionAsync();
    if (single) return confirm([exercise.id]);
    if (!merging) {
      setChosen((now) => (now.includes(exercise.id) ? now.filter((id) => id !== exercise.id) : [...now, exercise.id]));
      return;
    }
    Keyboard.dismiss();
    if (await ask({ title: `Merge into ${exercise.name}?`, action: 'Merge' })) confirm([exercise.id]);
  };

  const count = chosen.length;
  return (
    <Page
      over
      leave="close"
      title={merging ? 'Merge Into' : searchFor ? 'Choose Exercise' : single ? 'Replace Exercise' : 'Add Exercises'}
      titled
      actions={
        !merging && (
          <BarButton icon={{ ios: 'plus', android: 'add' }} label="New Exercise" onPress={() => startNew(typed)} />
        )
      }
      under={<SearchField start={searchFor} onSearch={setSearch} />}
      // While there's something chosen it's in reach over the keyboard too.
      typed={count > 0}
      foot={
        one ? undefined : (
          <GoButton
            kind="add"
            title={count === 0 ? 'Add Exercises' : `Add ${count} ${count === 1 ? 'Exercise' : 'Exercises'}`}
            disabled={count === 0}
            onPress={() => confirm(chosen)}
          />
        )
      }>
      <List
        items={items}
        none={!!loaded && items.length === 0}
        // What's looked for next is shown from its start.
        of={`${typed}|${muscle}|${equipment}`}
        filters={
          <>
            <Filter
              label="Muscle"
              all="All Muscles"
              options={muscles}
              names={muscleLabel}
              value={muscle}
              onChange={setMuscle}
            />
            <Filter
              label="Equipment"
              all="All Equipment"
              options={equipments}
              names={equipmentLabel}
              value={equipment}
              onChange={setEquipment}
            />
          </>
        }
        // What the workout or template already holds, marked so it isn't added twice by accident.
        added={new Set(around ? around.split(',') : [])}
        chosen={one ? null : chosen}
        onChoose={choose}
        onCreate={startNew}
      />
      {askSheet}
    </Page>
  );
}

type ListProps = {
  items: Item[];
  none: boolean;
  of: string;
  filters: ReactNode;
  added: ReadonlySet<string>;
  /** Null where a tap takes just the one. */
  chosen: string[] | null;
  onChoose: (exercise: Exercise) => void;
  onCreate: (name: string) => void;
};

function List({ items, none, of, filters, added, chosen, onChoose, onCreate }: ListProps) {
  const paper = usePaper();
  const { heading, end, scroll } = usePage();
  const list = useRef<FlashListRef<Item>>(null);
  useEffect(() => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
    scroll.set(0);
  }, [of, scroll]);
  return (
    <FlashList
      ref={list}
      data={items}
      extraData={chosen}
      keyExtractor={(item) => (item.type === 'exercise' ? item.key : item.type === 'title' ? item.title : 'create')}
      getItemType={(item) => item.type}
      onScroll={(e) => scroll.set(e.nativeEvent.contentOffset.y)}
      scrollEventThrottle={16}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      // The list is another one whenever what's looked for changes.
      maintainVisibleContentPosition={{ disabled: true }}
      contentContainerStyle={{ paddingTop: heading, paddingBottom: end }}
      ListHeaderComponent={<View style={styles.filters}>{filters}</View>}
      ListEmptyComponent={
        none ? (
          <Text accessibilityLiveRegion="polite" style={[words.text, styles.none, { color: paper.dim }]}>
            No Results
          </Text>
        ) : null
      }
      renderItem={({ item, index }) => {
        if (item.type === 'title') return <Title title={item.title} first={index === 0} />;
        if (item.type === 'create') return <CreateRow name={item.name} onPress={() => onCreate(item.name)} />;
        const { exercise } = item;
        return (
          <ChooseRow
            exercise={exercise}
            added={added.has(exercise.id)}
            turn={chosen ? chosen.indexOf(exercise.id) + 1 : undefined}
            onPress={() => onChoose(exercise)}
          />
        );
      }}
    />
  );
}

function Title({ title, first }: { title: string; first: boolean }) {
  const paper = usePaper();
  return (
    <Text
      accessibilityRole="header"
      maxFontSizeMultiplier={HEADING_SCALE}
      style={[styles.title, !first && styles.next, { color: paper.ink }]}>
      {title}
    </Text>
  );
}

type FilterProps<T extends string> = {
  label: string;
  /** What it says for none in particular. */
  all: string;
  options: readonly T[];
  names: Record<T, string>;
  value: T | null;
  onChange: (value: T | null) => void;
};

/** What the list is narrowed to, chosen from a menu under its word. */
function Filter<T extends string>({ label, all, options, names, value, onChange }: FilterProps<T>) {
  const paper = usePaper();
  const { openMenu } = usePage();
  const own = useRef<ComponentRef<typeof View>>(null);
  const color = value ? paper.ink : paper.dim;
  return (
    <Pressable
      ref={own}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value ? names[value] : 'All'}`}
      onPress={() => {
        Keyboard.dismiss();
        openMenu(
          [
            { title: all, selected: !value, onPress: () => onChange(null) },
            ...options.map((o) => ({ title: names[o], selected: value === o, onPress: () => onChange(o) })),
          ],
          own,
          'left',
        );
      }}
      style={({ pressed }) => [styles.filter, pressed && styles.pressed]}>
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.text, value && words.strong, { color }]}>
        {value ? names[value] : label}
      </Text>
      <Icon ios="chevron.down" android="keyboard_arrow_down" size={13} weight="semibold" color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Each word is a finger's width more than it looks, so the first starts that far out.
  filters: { marginTop: 5, marginBottom: 20, marginLeft: EDGE - 11, flexDirection: 'row' },
  filter: { height: 44, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', gap: 6 },
  pressed: { opacity: 0.55 },
  title: {
    marginHorizontal: EDGE,
    marginBottom: 18,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.7,
  },
  next: { marginTop: 40 },
  none: { marginTop: 20, marginHorizontal: EDGE },
});
