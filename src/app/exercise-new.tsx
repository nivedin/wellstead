import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput } from 'react-native';

import { Button } from '@/components/button';
import { useConfirm } from '@/components/confirm';
import { FormGroup, FormRow } from '@/components/form';
import { Menu } from '@/components/menu';
import { spacing, useColors } from '@/constants/theme';
import { createExercise, findExerciseByName, getExercise, updateExercise } from '@/db/exercises';
import { equipments, muscles, type Equipment, type Exercise, type ExerciseKind } from '@/db/types';
import { useQuery } from '@/db/use-query';
import { resolveNewExercise } from '@/lib/exercise-pick';
import { equipmentLabel, kindLabel, muscleLabel } from '@/lib/labels';

type Values = Pick<Exercise, 'name' | 'kind' | 'equipment' | 'muscle'>;

/** The type an exercise on this equipment usually is. */
const usualKind = (equipment: Equipment): ExerciseKind =>
  equipment === 'bodyweight' ? 'bodyweight_reps' : 'weight_reps';

/** A new custom exercise, or one being edited with `?id=`. */
export default function NewExercise() {
  // `name`, `muscle` and `equipment` come filled in from the picker's search and filters.
  const fill = useLocalSearchParams<{ id?: string; name?: string; muscle?: string; equipment?: string }>();
  const editing = useQuery((db) => (fill.id ? getExercise(db, fill.id) : Promise.resolve(null)), [fill.id], {
    live: false,
  });

  const gone = fill.id !== undefined && editing === null;
  useEffect(() => {
    if (gone) router.back();
  }, [gone]);

  if (fill.id) return editing ? <ExerciseForm editing={editing} start={editing} /> : null;

  const equipment = equipments.find((e) => e === fill.equipment) ?? 'barbell';
  return (
    <ExerciseForm
      start={{
        name: fill.name ?? '',
        muscle: muscles.find((m) => m === fill.muscle) ?? 'chest',
        equipment,
        kind: usualKind(equipment),
      }}
    />
  );
}

function ExerciseForm({ editing, start }: { editing?: Exercise; start: Values }) {
  const db = useSQLiteContext();
  const c = useColors();
  const [name, setName] = useState(start.name);
  const [muscle, setMuscle] = useState(start.muscle);
  const [equipment, setEquipment] = useState(start.equipment);
  const [kind, setKind] = useState(start.kind);
  // The type follows the equipment until it's been chosen: here, or when the exercise was made.
  const [kindChosen, setKindChosen] = useState(!!editing);
  const [confirm, confirmSheet] = useConfirm();

  const save = async () => {
    const existing = await findExerciseByName(db, name);
    if (existing && existing.id !== editing?.id) {
      const title = `“${existing.name}” already exists`;
      await confirm({ title, action: 'OK', destructive: false, cancel: false });
      return;
    }
    if (editing) {
      await updateExercise(db, editing.id, { name, kind, muscle, equipment });
      router.back();
      return;
    }
    const id = await createExercise(db, { name, kind, muscle, equipment });
    if (!resolveNewExercise(id)) router.back();
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}>
      <Stack.Screen
        options={{
          title: editing ? 'Edit Exercise' : 'New Exercise',
          headerLeft: () => <Button title="Cancel" variant="plain" size="small" header onPress={() => router.back()} />,
          headerRight: () => <Button title="Save" size="small" header disabled={!name.trim()} onPress={save} />,
        }}
      />
      <FormGroup>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Name"
          placeholderTextColor={c.textSecondary}
          autoFocus={!editing}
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
            onPress: () => {
              setKind(k);
              setKindChosen(true);
            },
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
            onPress: () => {
              setEquipment(e);
              if (!kindChosen) setKind(usualKind(e));
            },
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
