import { router, Stack, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';

import { Button } from '@/components/button';
import { useConfirm } from '@/components/confirm';
import { FormGroup, FormRow } from '@/components/form';
import { Icon } from '@/components/icon';
import { Menu, type MenuProps } from '@/components/menu';
import { KeypadArea, KeypadScrollView } from '@/components/keypad';
import { ReorderArea, ReorderHandle } from '@/components/reorder';
import { SetInput } from '@/components/set-input';
import { SwipeToDelete } from '@/components/swipe-to-delete';
import { restChoices, restTitle } from '@/components/workout-exercise';
import { radius, spacing, useColors } from '@/constants/theme';
import { listExercises } from '@/db/exercises';
import { newId } from '@/db/id';
import { getSettings } from '@/db/settings';
import {
  deleteTemplate,
  getTemplateDraft,
  listFolders,
  newTemplateDraft,
  saveTemplate,
  type TemplateDraft,
} from '@/db/templates';
import type { SetTag } from '@/db/types';
import { useQuery } from '@/db/use-query';
import { pickExercises } from '@/lib/exercise-pick';
import { parseDuration, parseNumber, setFields, setLabels, supersetLabels, tagTitles } from '@/lib/set-format';
import { formatDuration, fromDisplayWeight, toDisplayWeight } from '@/lib/units';

type DraftExercise = TemplateDraft['exercises'][number];

export default function TemplateEditor() {
  const db = useSQLiteContext();
  const c = useColors();
  const { id, folder } = useLocalSearchParams<{
    id: string;
    folder?: string;
  }>();
  const isNew = id === 'new';
  const [draft, setDraft] = useState<TemplateDraft | null>(() => (isNew ? newTemplateDraft(folder ?? null) : null));
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const exercises = useQuery((db) => listExercises(db), []);
  const folders = useQuery(listFolders, []);
  const settings = useQuery(getSettings, []);
  const [confirm, confirmSheet] = useConfirm();

  useEffect(() => {
    if (!isNew) getTemplateDraft(db, id).then(setDraft);
  }, [db, id, isNew]);

  // Leave only after the render that clears `dirty`, so the guard below lets us out.
  useEffect(() => {
    if (leaving) router.back();
  }, [leaving]);

  usePreventRemove(dirty && !leaving, async () => {
    if (await confirm({ title: 'Discard changes?', action: 'Discard', cancel: 'Keep Editing' })) setLeaving(true);
  });

  if (!draft || !exercises || !folders || !settings) return null;

  const byId = new Map(exercises.map((e) => [e.id, e]));
  const labels = supersetLabels(draft.exercises);
  const unit = settings.unit;

  const update = (patch: Partial<TemplateDraft>) => {
    setDraft({ ...draft, ...patch });
    setDirty(true);
  };
  const updateExercise = (exerciseId: string, patch: Partial<DraftExercise>) =>
    update({
      exercises: draft.exercises.map((e) => (e.id === exerciseId ? { ...e, ...patch } : e)),
    });

  const save = async () => {
    await saveTemplate(db, draft);
    setLeaving(true);
  };

  const addExercises = () =>
    pickExercises(
      (ids) => {
        setDirty(true);
        setDraft(
          (d) =>
            d && {
              ...d,
              exercises: [
                ...d.exercises,
                ...ids.map((exercise_id) => ({
                  id: newId(),
                  exercise_id,
                  superset_id: null,
                  rest_seconds: null,
                  notes: '',
                  sets: [
                    {
                      id: newId(),
                      tag: 'normal' as SetTag,
                      weight_kg: null,
                      reps: null,
                      seconds: null,
                    },
                  ],
                })),
              ],
            },
        );
      },
      { around: draft.exercises.map((e) => e.exercise_id) },
    );

  const folderName = folders.find((f) => f.id === draft.folder_id)?.name ?? 'None';

  const move = (exerciseId: string, to: number) => {
    const entry = draft.exercises.find((e) => e.id === exerciseId);
    if (!entry) return;
    const list = draft.exercises.filter((e) => e.id !== exerciseId);
    list.splice(to, 0, entry);
    update({ exercises: list });
  };

  const fieldOrder = draft.exercises.flatMap((e) => {
    const exercise = byId.get(e.exercise_id);
    const fields = exercise ? setFields(exercise, e.sets) : [];
    return e.sets.flatMap((s) => fields.map((field) => `${s.id}:${field}`));
  });

  return (
    // Sets already there when the editor opens don't animate in; only ones added later.
    <LayoutAnimationConfig skipEntering>
      <KeypadArea order={fieldOrder}>
        <ReorderArea
          items={draft.exercises.map((e) => ({
            id: e.id,
            title: byId.get(e.exercise_id)?.name ?? '',
            badge: labels.get(e.id),
          }))}
          onMove={move}>
          <KeypadScrollView
            style={{ backgroundColor: c.background }}
            contentInsetAdjustmentBehavior="automatic"
            automaticallyAdjustKeyboardInsets
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}>
            <Stack.Screen
              options={{
                title: isNew ? 'New Template' : 'Edit Template',
                headerLeft: () => <Button title="Cancel" variant="plain" size="small" onPress={() => router.back()} />,
                headerRight: () => <Button title="Save" size="small" disabled={!draft.name.trim()} onPress={save} />,
              }}
            />

            <TextInput
              value={draft.name}
              onChangeText={(name) => update({ name })}
              placeholder="Template Name"
              placeholderTextColor={c.textSecondary}
              autoFocus={isNew}
              style={[styles.name, { color: c.text }]}
            />
            <TextInput
              value={draft.notes}
              onChangeText={(notes) => update({ notes })}
              placeholder="Notes"
              placeholderTextColor={c.textSecondary}
              multiline
              style={[styles.notes, { color: c.text }]}
            />

            <FormGroup>
              <Menu
                fill
                title="Folder"
                actions={[
                  {
                    title: 'None',
                    selected: !draft.folder_id,
                    onPress: () => update({ folder_id: null }),
                  },
                  ...folders.map((f) => ({
                    title: f.name,
                    selected: f.id === draft.folder_id,
                    onPress: () => update({ folder_id: f.id }),
                  })),
                ]}>
                <FormRow label="Folder" value={folderName} />
              </Menu>
            </FormGroup>

            {draft.exercises.map((entry, index) => {
              const exercise = byId.get(entry.exercise_id);
              if (!exercise) return null;
              const kind = exercise.kind;
              const weighed = setFields(exercise, entry.sets).includes('weight');
              const others = draft.exercises.filter((e) => e.id !== entry.id);
              const rest = entry.rest_seconds ?? exercise.rest_seconds ?? settings.default_rest_seconds;
              const actions: MenuProps['actions'] = [
                {
                  title: 'Rest Timer',
                  value: restTitle(rest),
                  icon: { ios: 'timer', android: 'timer' },
                  actions: [
                    {
                      title: 'Default',
                      selected: entry.rest_seconds == null,
                      onPress: () => updateExercise(entry.id, { rest_seconds: null }),
                    },
                    ...restChoices.map((s) => ({
                      title: restTitle(s),
                      selected: entry.rest_seconds === s,
                      onPress: () => updateExercise(entry.id, { rest_seconds: s }),
                    })),
                  ],
                },
                others.length > 0 && {
                  title: 'Superset With',
                  icon: { ios: 'link', android: 'link' },
                  actions: others.map((o) => ({
                    title: byId.get(o.exercise_id)?.name ?? '',
                    selected: !!entry.superset_id && o.superset_id === entry.superset_id,
                    onPress: () => {
                      const group = entry.superset_id ?? newId();
                      update({
                        exercises: draft.exercises.map((e) =>
                          e.id === entry.id || e.id === o.id || (o.superset_id && e.superset_id === o.superset_id)
                            ? { ...e, superset_id: group }
                            : e,
                        ),
                      });
                    },
                  })),
                },
                !!entry.superset_id && {
                  title: 'Remove From Superset',
                  onPress: () => {
                    const rest = draft.exercises.map((e) => (e.id === entry.id ? { ...e, superset_id: null } : e));
                    const lone = rest.filter((e) => e.superset_id === entry.superset_id).length < 2;
                    update({
                      exercises: lone
                        ? rest.map((e) => (e.superset_id === entry.superset_id ? { ...e, superset_id: null } : e))
                        : rest,
                    });
                  },
                },
                {
                  title: 'Replace Exercise',
                  icon: { ios: 'arrow.left.arrow.right', android: 'swap_horiz' },
                  onPress: () =>
                    pickExercises(
                      ([exerciseId]) => exerciseId && updateExercise(entry.id, { exercise_id: exerciseId }),
                      { single: true, replacing: entry.exercise_id },
                    ),
                },
                {
                  title: 'Remove Exercise',
                  icon: { ios: 'trash', android: 'delete' },
                  destructive: true,
                  onPress: () =>
                    update({
                      exercises: draft.exercises.filter((e) => e.id !== entry.id),
                    }),
                },
              ];
              const setLabelList = setLabels(entry.sets);
              const updateSet = (setId: string, patch: Partial<DraftExercise['sets'][number]>) =>
                updateExercise(entry.id, {
                  sets: entry.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)),
                });

              return (
                <View key={entry.id} style={[styles.card, { backgroundColor: c.surface }]}>
                  <ReorderHandle index={index}>
                    <Menu actions={actions} title={exercise.name} fill>
                      <View style={styles.header}>
                        {labels.get(entry.id) && (
                          <View style={[styles.badge, { backgroundColor: c.accentTint }]}>
                            <Text style={[styles.badgeText, { color: c.accent }]}>{labels.get(entry.id)}</Text>
                          </View>
                        )}
                        <Text style={[styles.exerciseName, { color: c.accent }]}>{exercise.name}</Text>
                        <Icon ios="ellipsis" android="more_horiz" color={c.textSecondary} />
                      </View>
                    </Menu>
                  </ReorderHandle>

                  <View style={styles.row}>
                    <Text style={[styles.column, styles.setCol, { color: c.textSecondary }]}>SET</Text>
                    <View style={styles.flex} />
                    {kind === 'duration' ? (
                      <Text style={[styles.column, styles.timeCol, { color: c.textSecondary }]}>TIME</Text>
                    ) : (
                      <>
                        {weighed && (
                          <Text style={[styles.column, styles.valueCol, { color: c.textSecondary }]}>
                            {kind === 'bodyweight_reps' ? `+${unit.toUpperCase()}` : unit.toUpperCase()}
                          </Text>
                        )}
                        <Text style={[styles.column, styles.valueCol, { color: c.textSecondary }]}>REPS</Text>
                      </>
                    )}
                  </View>

                  {entry.sets.map((set, i) => (
                    <SwipeToDelete
                      key={set.id}
                      onDelete={() => updateExercise(entry.id, { sets: entry.sets.filter((s) => s.id !== set.id) })}>
                      <View style={[styles.row, styles.setRow]}>
                        <View style={styles.setCol}>
                          <Menu
                            title={`Set ${setLabelList[i]}`}
                            actions={[
                              ...(['warmup', 'normal', 'drop', 'failure'] as SetTag[]).map((tag) => ({
                                title: tagTitles[tag],
                                selected: set.tag === tag,
                                onPress: () => updateSet(set.id, { tag }),
                              })),
                              {
                                title: 'Delete Set',
                                icon: { ios: 'trash', android: 'delete' },
                                destructive: true,
                                onPress: () =>
                                  updateExercise(entry.id, {
                                    sets: entry.sets.filter((s) => s.id !== set.id),
                                  }),
                              },
                            ]}>
                            <View style={styles.setLabel}>
                              <Text
                                style={[
                                  styles.setLabelText,
                                  {
                                    color:
                                      set.tag === 'normal' ? c.text : set.tag === 'warmup' ? c.textSecondary : c.accent,
                                  },
                                ]}>
                                {setLabelList[i]}
                              </Text>
                            </View>
                          </Menu>
                        </View>
                        <View style={styles.flex} />
                        {kind === 'duration' ? (
                          <SetInput
                            id={`${set.id}:time`}
                            kind="time"
                            unit={unit}
                            value={set.seconds == null ? '' : formatDuration(set.seconds)}
                            onChange={(t) => updateSet(set.id, { seconds: parseDuration(t) })}
                            style={styles.timeCol}
                          />
                        ) : (
                          <>
                            {weighed && (
                              <SetInput
                                id={`${set.id}:weight`}
                                kind="weight"
                                unit={unit}
                                signed={kind === 'bodyweight_reps'}
                                value={set.weight_kg == null ? '' : String(toDisplayWeight(set.weight_kg, unit))}
                                onChange={(t) => {
                                  const v = parseNumber(t);
                                  updateSet(set.id, {
                                    weight_kg: v == null ? null : fromDisplayWeight(v, unit),
                                  });
                                }}
                                style={styles.valueCol}
                              />
                            )}
                            <SetInput
                              id={`${set.id}:reps`}
                              kind="reps"
                              unit={unit}
                              value={set.reps == null ? '' : String(set.reps)}
                              onChange={(t) => {
                                const v = parseNumber(t);
                                updateSet(set.id, {
                                  reps: v == null ? null : Math.round(v),
                                });
                              }}
                              style={styles.valueCol}
                            />
                          </>
                        )}
                      </View>
                    </SwipeToDelete>
                  ))}

                  <Button
                    title="Add Set"
                    variant="plain"
                    size="small"
                    style={styles.addSet}
                    onPress={() => {
                      const last = entry.sets.at(-1);
                      updateExercise(entry.id, {
                        sets: [
                          ...entry.sets,
                          {
                            id: newId(),
                            tag: 'normal',
                            weight_kg: last?.weight_kg ?? null,
                            reps: last?.reps ?? null,
                            seconds: last?.seconds ?? null,
                          },
                        ],
                      });
                    }}
                  />
                </View>
              );
            })}

            <Button title="Add Exercises" variant="tinted" onPress={addExercises} />
            {!isNew && (
              <Button
                title="Delete Template"
                variant="destructive"
                onPress={async () => {
                  if (!(await confirm({ title: `Delete “${draft.name}”?`, action: 'Delete Template' }))) return;
                  await deleteTemplate(db, draft.id);
                  setLeaving(true);
                }}
              />
            )}
          </KeypadScrollView>
          {confirmSheet}
        </ReorderArea>
      </KeypadArea>
    </LayoutAnimationConfig>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.xl * 2,
  },
  name: { fontSize: 28, fontWeight: '700', paddingVertical: 0 },
  notes: { fontSize: 17, paddingVertical: 0, marginTop: -spacing.sm },
  card: {
    borderRadius: radius.group,
    borderCurve: 'continuous',
    paddingVertical: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  badge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { fontSize: 13, fontWeight: '700' },
  exerciseName: { flex: 1, fontSize: 17, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  setRow: { minHeight: 44 },
  column: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    paddingVertical: spacing.xs,
  },
  flex: { flex: 1 },
  setCol: { width: 36, alignItems: 'center' },
  valueCol: { width: 72 },
  timeCol: { width: 152 },
  setLabel: {
    minWidth: 36,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setLabelText: {
    fontSize: 17,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  addSet: { alignSelf: 'center', marginTop: spacing.xs },
});
