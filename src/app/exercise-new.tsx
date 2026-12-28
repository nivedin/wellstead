import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';

import { useConfirm } from '@/components/confirm';
import { WorkedBody } from '@/components/exercise/worked-body';
import { FormRow } from '@/components/form';
import { Menu } from '@/components/menu';
import { GoButton } from '@/components/one/controls';
import { Page, PageName, PageScroll, usePage } from '@/components/page/page';
import { EDGE } from '@/components/tabs/parts';
import { createExercise, findExerciseByName, getExercise, updateExercise } from '@/db/exercises';
import { equipments, muscles, type Equipment, type Exercise, type ExerciseKind } from '@/db/types';
import { useQuery } from '@/db/use-query';
import { resolveNewExercise } from '@/lib/exercise-pick';
import { equipmentLabel, kindLabel, muscleLabel } from '@/lib/labels';
import { PAST } from '@/lib/tabs/turntable';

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

  if (fill.id)
    return editing ? <ExerciseForm editing={editing} start={editing} /> : <Page over leave="close" title="" />;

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
  const [values, setValues] = useState(start);
  // The type follows the equipment until it's been chosen: here, or when the exercise was made.
  const [kindChosen, setKindChosen] = useState(!!editing);
  const [confirm, confirmSheet] = useConfirm();
  const { name, muscle, equipment, kind } = values;
  const change = (to: Partial<Values>) => setValues((now) => ({ ...now, ...to }));

  // A second tap while the first is being saved would make it twice.
  const saving = useRef(false);
  const save = async () => {
    if (saving.current) return;
    saving.current = true;
    try {
      const existing = await findExerciseByName(db, name);
      if (existing && existing.id !== editing?.id) {
        Keyboard.dismiss();
        await confirm({ title: `“${existing.name}” already exists`, action: 'OK', destructive: false, cancel: false });
      } else if (editing) {
        await updateExercise(db, editing.id, values);
        router.back();
      } else {
        const id = await createExercise(db, values);
        if (!resolveNewExercise(id)) router.back();
      }
    } finally {
      saving.current = false;
    }
  };

  return (
    <Page
      over
      leave="close"
      title={name.trim() || (editing ? 'Edit Exercise' : 'New Exercise')}
      typed
      foot={<GoButton kind="save" title="Save" disabled={!name.trim()} onPress={save} />}>
      <PageScroll
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* A tap beside the name puts the keyboard away. */}
        <Pressable accessible={false} onPress={Keyboard.dismiss}>
          <PageName
            label="Name"
            value={name}
            placeholder="Exercise Name"
            onChange={(next) => change({ name: next })}
            // With a name already, what's left to choose is under the keyboard.
            autoFocus={!start.name}
          />
          <Body muscle={muscle} />
          <View style={styles.rows}>
            <Menu
              fill
              title="Muscle"
              actions={muscles.map((m) => ({
                title: muscleLabel[m],
                selected: m === muscle,
                onPress: () => change({ muscle: m }),
              }))}>
              <FormRow label="Muscle" value={muscleLabel[muscle]} lit />
            </Menu>
            <Menu
              fill
              title="Equipment"
              actions={equipments.map((e) => ({
                title: equipmentLabel[e],
                selected: e === equipment,
                onPress: () => change({ equipment: e, ...(!kindChosen && { kind: usualKind(e) }) }),
              }))}>
              <FormRow label="Equipment" value={equipmentLabel[equipment]} />
            </Menu>
            <Menu
              fill
              title="Type"
              actions={(Object.keys(kindLabel) as ExerciseKind[]).map((k) => ({
                title: kindLabel[k],
                selected: k === kind,
                onPress: () => {
                  change({ kind: k });
                  setKindChosen(true);
                },
              }))}>
              <FormRow label="Type" value={kindLabel[kind]} />
            </Menu>
          </View>
        </Pressable>
      </PageScroll>
      {confirmSheet}
    </Page>
  );
}

/** The three rows under the body, and how far up on it they start. */
const ROWS = 3 * 56;
const ONTO = 34;
/** The name over it, on a line. */
const NAME = 40;

/** What it's for, lit on the body: as large as leaves the rows in sight. */
function Body({ muscle }: { muscle: Exercise['muscle'] }) {
  const { tall, heading, footed } = usePage();
  const room = tall - heading - NAME - ROWS - footed + ONTO;
  return <WorkedBody muscle={muscle} height={Math.max(PAST.height * 0.6, room)} />;
}

const styles = StyleSheet.create({
  rows: { marginTop: -ONTO, paddingHorizontal: EDGE },
});
