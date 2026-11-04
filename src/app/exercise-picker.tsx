import { FlashList } from '@shopify/flash-list';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { Icon, type IconName } from '@/components/icon';
import { Menu } from '@/components/menu';
import { spacing, useColors } from '@/constants/theme';
import { listExercises, listRecentExercises } from '@/db/exercises';
import { equipments, muscles, type Equipment, type Exercise, type Muscle } from '@/db/types';
import { useQuery } from '@/db/use-query';
import { resolvePick } from '@/lib/exercise-pick';
import { equipmentLabel, muscleLabel } from '@/lib/labels';

type Item = { type: 'header'; title: string } | { type: 'exercise'; exercise: Exercise; key: string };

const chevron: IconName = { ios: 'chevron.down', android: 'keyboard_arrow_down' };

export default function ExercisePicker() {
  const c = useColors();
  const { single } = useLocalSearchParams<{ single?: string }>();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [muscle, setMuscle] = useState<Muscle | null>(null);
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  const exercises = useQuery((db) => listExercises(db, { search, muscle, equipment }), [search, muscle, equipment]);
  const recent = useQuery(listRecentExercises, []);

  const all = (exercises ?? []).map((e): Item => ({ type: 'exercise', exercise: e, key: e.id }));
  // Recent shows only on the unfiltered list, above everything.
  const items: Item[] =
    !search.trim() && !muscle && !equipment && recent?.length
      ? [
          { type: 'header', title: 'Recent' },
          ...recent.map((e): Item => ({ type: 'exercise', exercise: e, key: `recent:${e.id}` })),
          { type: 'header', title: 'All Exercises' },
          ...all,
        ]
      : all;

  const confirm = (ids: string[]) => {
    router.back();
    resolvePick(ids);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen
        options={{
          title: single ? 'Replace Exercise' : 'Add Exercises',
          headerSearchBarOptions: {
            placeholder: 'Search',
            hideWhenScrolling: false,
            onChangeText: (e) => setSearch(e.nativeEvent.text),
          },
          headerLeft: () => <Button title="Cancel" variant="plain" size="small" onPress={() => router.back()} />,
          headerRight: () => (
            <View style={styles.headerRight}>
              <Pressable hitSlop={8} accessibilityLabel="New Exercise" onPress={() => router.push('/exercise-new')}>
                <Icon ios="plus" android="add" color={c.accent} />
              </Pressable>
              {!single && (
                <Button
                  title={selected.length ? `Add (${selected.length})` : 'Add'}
                  size="small"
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
        keyExtractor={(item) => (item.type === 'header' ? item.title : item.key)}
        getItemType={(item) => item.type}
        renderItem={({ item }) => {
          if (item.type === 'header') {
            return <Text style={[styles.header, { color: c.textSecondary }]}>{item.title}</Text>;
          }
          const exercise = item.exercise;
          const index = selected.indexOf(exercise.id);
          return (
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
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
              {index >= 0 && (
                <View style={[styles.order, { backgroundColor: c.accentFill }]}>
                  <Text style={[styles.orderText, { color: c.onAccent }]}>{index + 1}</Text>
                </View>
              )}
            </Pressable>
          );
        }}
        ItemSeparatorComponent={({ leadingItem, trailingItem }: { leadingItem: Item; trailingItem: Item }) =>
          leadingItem.type === 'exercise' && trailingItem?.type === 'exercise' ? (
            <View style={[styles.separator, { backgroundColor: c.separator }]} />
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  filters: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  header: { fontSize: 15, fontWeight: '600', paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: 12 },
  text: { flex: 1, gap: 2 },
  name: { fontSize: 17 },
  meta: { fontSize: 13 },
  order: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  orderText: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: spacing.md },
});
