import { FlashList } from '@shopify/flash-list';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { spacing, useColors } from '@/constants/theme';
import { listExercises } from '@/db/exercises';
import { useQuery } from '@/db/use-query';
import { equipmentLabel, muscleLabel } from '@/lib/labels';

export default function ExercisesScreen() {
  const c = useColors();
  const [search, setSearch] = useState('');
  const exercises = useQuery((db) => listExercises(db, { search }), [search]);

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Exercises',
          headerRight: () => (
            <Pressable hitSlop={8} accessibilityLabel="New Exercise" onPress={() => router.push('/exercise-new')}>
              <Icon ios="plus" android="add" color={c.accent} />
            </Pressable>
          ),
          headerSearchBarOptions: {
            placeholder: 'Search',
            onChangeText: (e) => setSearch(e.nativeEvent.text),
          },
        }}
      />
      <FlashList
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        data={exercises ?? []}
        keyExtractor={(e) => e.id}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/exercises/[id]', params: { id: item.id } })}
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
            <Text style={[styles.name, { color: c.text }]}>{item.name}</Text>
            <Text style={[styles.meta, { color: c.textSecondary }]}>
              {muscleLabel[item.muscle]} · {equipmentLabel[item.equipment]}
            </Text>
          </Pressable>
        )}
        ItemSeparatorComponent={() => <View style={[styles.separator, { backgroundColor: c.separator }]} />}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 4, gap: 2 },
  name: { fontSize: 17 },
  meta: { fontSize: 13 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: spacing.md },
});
