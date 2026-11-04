import { FlashList } from '@shopify/flash-list';
import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { spacing, useColors } from '@/constants/theme';
import { listExercises } from '@/db/exercises';
import { useQuery } from '@/db/use-query';
import { resolvePick } from '@/lib/exercise-pick';
import { equipmentLabel, muscleLabel } from '@/lib/labels';

export default function ExercisePicker() {
  const c = useColors();
  const { single } = useLocalSearchParams<{ single?: string }>();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const exercises = useQuery((db) => listExercises(db, { search }), [search]);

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
        data={exercises ?? []}
        extraData={selected}
        keyExtractor={(e) => e.id}
        renderItem={({ item }) => {
          const index = selected.indexOf(item.id);
          return (
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                if (single) return confirm([item.id]);
                setSelected(index >= 0 ? selected.filter((id) => id !== item.id) : [...selected, item.id]);
              }}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
              <View style={styles.text}>
                <Text style={[styles.name, { color: c.text }]}>{item.name}</Text>
                <Text style={[styles.meta, { color: c.textSecondary }]}>
                  {muscleLabel[item.muscle]} · {equipmentLabel[item.equipment]}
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
        ItemSeparatorComponent={() => <View style={[styles.separator, { backgroundColor: c.separator }]} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: 12 },
  text: { flex: 1, gap: 2 },
  name: { fontSize: 17 },
  meta: { fontSize: 13 },
  order: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  orderText: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: spacing.md },
});
