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
import { SetUndo } from '@/components/set-undo';
import { SwipeToDelete } from '@/components/swipe-to-delete';
import { OwnRestDial, restTitle } from '@/components/rest-dial';
import { unitAction } from '@/components/unit-action';
import { radius, spacing, useColors } from '@/constants/theme';
import { listExercises, updateExercise as saveExercise } from '@/db/exercises';
import { newId } from '@/db/id';
import {
  deleteTemplate,
  getTemplateDraft,
  listFolders,
  newTemplateDraft,
  saveTemplate,
  type TemplateDraft,
} from '@/db/templates';
import type { SetTag } from '@/db/types';
import { useQuery, useSettings } from '@/db/use-query';
import { pickExercises } from '@/lib/exercise-pick';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { platesLine } from '@/lib/plates';
import {
  isAssisted,
  parseDuration,
  parseNumber,
  setFields,
  setLabels,
  supersetLabels,
  tagTitles,
  weightFieldText,
  weightFromField,
} from '@/lib/set-format';
import { clearUndo, offerUndo } from '@/lib/undo';
import { formatDuration } from '@/lib/units';
import { useScreenReader } from '@/lib/use-screen-reader';

type DraftExercise = TemplateDraft['exercises'][number];

/** An exercise left alone in a superset is in none. */
const withoutLoneSupersets = (exercises: DraftExercise[]) =>
  exercises.map((e) =>
    e.superset_id && exercises.filter((other) => other.superset_id === e.superset_id).length < 2
      ? { ...e, superset_id: null }
      : e,
  );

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
  // Which exercise the rest dial is for. It keeps the exercise while it closes.
  const [restFor, setRestFor] = useState({ id: '', open: false });
  const exercises = useQuery((db) => listExercises(db), []);
  const folders = useQuery(listFolders, []);
  const settings = useSettings();
  const [confirm, confirmSheet] = useConfirm();
  const screenReader = useScreenReader();

  useEffect(() => {
    if (isNew) return;
    // A template that's gone, such as one deleted on another phone, has nothing to edit.
    getTemplateDraft(db, id).then(
      (found) => (found ? setDraft(found) : router.back()),
      () => router.back(),
    );
  }, [db, id, isNew]);

  // An Undo offered here puts a set back in this draft only.
  useEffect(() => clearUndo, []);

  // Leave only after the render that clears `dirty`, so the guard below lets us out.
  useEffect(() => {
    if (leaving) router.back();
  }, [leaving]);

  usePreventRemove(dirty && !leaving, async () => {
    if (await confirm({ title: 'Discard changes?', action: 'Discard', cancel: 'Keep Editing' })) setLeaving(true);
  });

  if (!draft || !exercises || !folders || !settings) return null;

  const byId = new Map(exercises.map((e) => [e.id, e]));
  const resting = draft.exercises.find((e) => e.id === restFor.id);
  const labels = supersetLabels(draft.exercises);
  const update = (patch: Partial<TemplateDraft>) => {
    setDraft({ ...draft, ...patch });
    setDirty(true);
  };
  const updateExercise = (exerciseId: string, patch: Partial<DraftExercise>) =>
    update({
      exercises: draft.exercises.map((e) => (e.id === exerciseId ? { ...e, ...patch } : e)),
    });

  // Gone at once, with a few seconds to put it back where it was.
  const removeSet = (entry: DraftExercise, setId: string) => {
    const at = entry.sets.findIndex((s) => s.id === setId);
    if (at < 0) return;
    const set = entry.sets[at];
    updateExercise(entry.id, { sets: entry.sets.filter((s) => s.id !== setId) });
    offerUndo(() =>
      setDraft(
        (d) =>
          d && {
            ...d,
            exercises: d.exercises.map((e) =>
              e.id === entry.id && !e.sets.some((s) => s.id === setId)
                ? { ...e, sets: [...e.sets.slice(0, at), set, ...e.sets.slice(at)] }
                : e,
            ),
          },
      ),
    );
  };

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
                headerLeft: () => <Button title="Cancel" variant="plain" size="small" header onPress={() => router.back()} />,
                headerRight: () => <Button title="Save" size="small" header disabled={!draft.name.trim()} onPress={save} />,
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
              const assisted = isAssisted(exercise);
              const unit = exercise.unit ?? settings.unit;
              const others = draft.exercises.filter((e) => e.id !== entry.id);
              const defaultRest = exercise.rest_seconds ?? settings.default_rest_seconds;
              const rest = entry.rest_seconds ?? defaultRest;
              const actions: MenuProps['actions'] = [
                {
                  title: 'Rest Timer',
                  value: restTitle(rest),
                  icon: { ios: 'timer', android: 'timer' },
                  onPress: () => setRestFor({ id: entry.id, open: true }),
                },
                // The exercise's own, wherever it's used: it's saved at once, not with the template.
                weighed && unitAction(exercise.unit, settings.unit, (unit) => saveExercise(db, exercise.id, { unit })),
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
                  onPress: () =>
                    update({
                      exercises: withoutLoneSupersets(
                        draft.exercises.map((e) => (e.id === entry.id ? { ...e, superset_id: null } : e)),
                      ),
                    }),
                },
                screenReader &&
                  index > 0 && {
                    title: 'Move Up',
                    icon: { ios: 'arrow.up', android: 'arrow_upward' },
                    onPress: () => move(entry.id, index - 1),
                  },
                screenReader &&
                  index < draft.exercises.length - 1 && {
                    title: 'Move Down',
                    icon: { ios: 'arrow.down', android: 'arrow_downward' },
                    onPress: () => move(entry.id, index + 1),
                  },
                {
                  title: 'Replace Exercise',
                  icon: { ios: 'arrow.left.arrow.right', android: 'swap_horiz' },
                  onPress: () =>
                    pickExercises(
                      ([exerciseId]) =>
                        exerciseId &&
                        // The sets and their tags stay; the old exercise's numbers and rest time don't fit the new one.
                        updateExercise(entry.id, {
                          exercise_id: exerciseId,
                          rest_seconds: null,
                          sets: entry.sets.map((s) => ({ ...s, weight_kg: null, reps: null, seconds: null })),
                        }),
                      {
                        single: true,
                        replacing: entry.exercise_id,
                        around: draft.exercises.map((e) => e.exercise_id),
                      },
                    ),
                },
                {
                  title: 'Remove Exercise',
                  icon: { ios: 'trash', android: 'delete' },
                  destructive: true,
                  onPress: () =>
                    update({ exercises: withoutLoneSupersets(draft.exercises.filter((e) => e.id !== entry.id)) }),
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
                    <Text
                      maxFontSizeMultiplier={MAX_TEXT_SCALE}
                      style={[styles.column, styles.setCol, { color: c.textSecondary }]}>
                      SET
                    </Text>
                    <View style={styles.flex} />
                    {kind === 'duration' ? (
                      <Text
                        maxFontSizeMultiplier={MAX_TEXT_SCALE}
                        style={[styles.column, styles.timeCol, { color: c.textSecondary }]}>
                        TIME
                      </Text>
                    ) : (
                      <>
                        {weighed && (
                          <Text
                            maxFontSizeMultiplier={MAX_TEXT_SCALE}
                            style={[styles.column, styles.valueCol, { color: c.textSecondary }]}>
                            {(assisted ? '−' : kind === 'bodyweight_reps' ? '+' : '') + unit.toUpperCase()}
                          </Text>
                        )}
                        <Text
                          maxFontSizeMultiplier={MAX_TEXT_SCALE}
                          style={[styles.column, styles.valueCol, { color: c.textSecondary }]}>
                          REPS
                        </Text>
                      </>
                    )}
                  </View>

                  {entry.sets.map((set, i) => (
                    <SwipeToDelete key={set.id} onDelete={() => removeSet(entry, set.id)}>
                      <View style={[styles.row, styles.setRow]}>
                        <View style={styles.setCol}>
                          <Menu
                            title={`Set ${setLabelList[i]}`}
                            label={[`Set ${setLabelList[i]}`, set.tag !== 'normal' && tagTitles[set.tag]]
                              .filter(Boolean)
                              .join(', ')}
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
                                onPress: () => removeSet(entry, set.id),
                              },
                            ]}>
                            <View style={styles.setLabel}>
                              <Text
                                maxFontSizeMultiplier={MAX_TEXT_SCALE}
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
                                signed={kind === 'bodyweight_reps' && !assisted}
                                value={weightFieldText(set.weight_kg, unit, assisted)}
                                note={(text) => platesLine(exercise, parseNumber(text), unit)}
                                onChange={(t) => updateSet(set.id, { weight_kg: weightFromField(t, unit, assisted) })}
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
          {resting && (
            <OwnRestDial
              visible={restFor.open}
              onClose={() => setRestFor({ ...restFor, open: false })}
              own={resting.rest_seconds}
              fallback={byId.get(resting.exercise_id)?.rest_seconds ?? settings.default_rest_seconds}
              onChange={(rest_seconds) => updateExercise(resting.id, { rest_seconds })}
            />
          )}
          {confirmSheet}
        </ReorderArea>
        <SetUndo />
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
  // A 44pt target around the number, pulled back to the 36 by 34 it takes up in the row.
  setLabel: {
    width: 44,
    height: 44,
    marginHorizontal: -4,
    marginVertical: -5,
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
