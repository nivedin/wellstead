import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput } from 'react-native';

import { Button } from '@/components/button';
import { useConfirm } from '@/components/confirm';
import { FormGroup, FormRow } from '@/components/form';
import { Menu } from '@/components/menu';
import { spacing, useColors } from '@/constants/theme';
import { createExercise, findExerciseByName } from '@/db/exercises';
import { equipments, muscles, type Equipment, type ExerciseKind, type Muscle } from '@/db/types';
import { equipmentLabel, kindLabel, muscleLabel } from '@/lib/labels';

export default function NewExercise() {
  const db = useSQLiteContext();
  const c = useColors();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ExerciseKind>('weight_reps');
  const [muscle, setMuscle] = useState<Muscle>('chest');
  const [equipment, setEquipment] = useState<Equipment>('barbell');
  const [confirm, confirmSheet] = useConfirm();

  const save = async () => {
    const existing = await findExerciseByName(db, name);
    if (existing) {
      await confirm({ title: `“${existing.name}” already exists`, action: 'OK', destructive: false, cancel: false });
      return;
    }
    await createExercise(db, { name, kind, muscle, equipment });
    router.back();
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}>
      <Stack.Screen
        options={{
          title: 'New Exercise',
          headerLeft: () => <Button title="Cancel" variant="plain" size="small" onPress={() => router.back()} />,
          headerRight: () => <Button title="Save" size="small" disabled={!name.trim()} onPress={save} />,
        }}
      />
      <FormGroup>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Name"
          placeholderTextColor={c.textSecondary}
          autoFocus
          style={[styles.input, { color: c.text }]}
        />
      </FormGroup>
      <FormGroup>
        <Menu
          fill
          title="Type"
          actions={(Object.keys(kindLabel) as ExerciseKind[]).map((k) => ({
            title: kindLabel[k],
            selected: k === kind,
            onPress: () => setKind(k),
          }))}>
          <FormRow label="Type" value={kindLabel[kind]} />
        </Menu>
        <Menu
          fill
          title="Muscle"
          actions={muscles.map((m) => ({
            title: muscleLabel[m],
            selected: m === muscle,
            onPress: () => setMuscle(m),
          }))}>
          <FormRow label="Muscle" value={muscleLabel[muscle]} separator />
        </Menu>
        <Menu
          fill
          title="Equipment"
          actions={equipments.map((e) => ({
            title: equipmentLabel[e],
            selected: e === equipment,
            onPress: () => setEquipment(e),
          }))}>
          <FormRow label="Equipment" value={equipmentLabel[equipment]} separator />
        </Menu>
      </FormGroup>
      {confirmSheet}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
  input: { fontSize: 17, paddingHorizontal: spacing.md, height: 48 },
});
