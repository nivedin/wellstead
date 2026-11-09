import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { BodyFigure } from '@/components/body/body-figure';
import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { Icon } from '@/components/icon';
import { Menu, type MenuAction, type MenuProps } from '@/components/menu';
import { ReorderHandle } from '@/components/reorder';
import { SetInput } from '@/components/set-input';
import { SwipeToDelete } from '@/components/swipe-to-delete';
import { radius, spacing, useColors } from '@/constants/theme';
import { fillSets } from '@/db/recommend';
import type { Settings } from '@/db/settings';
import type { ExerciseKind, SetTag, WorkoutSet } from '@/db/types';
import {
  addSet,
  completeSet,
  createSuperset,
  deleteSet,
  leaveSuperset,
  matchPrevious,
  removeWorkoutExercise,
  startRest,
  uncompleteSet,
  updateSet,
  updateWorkoutExercise,
  type WorkoutDetail,
} from '@/db/workouts';
import { pickExercises } from '@/lib/exercise-pick';
import { exerciseMuscles } from '@/lib/muscle-progress';
import { recordSetId } from '@/lib/progress';
import { setsToFill, type Suggestion } from '@/lib/progression';
import { scheduleRestAlert } from '@/lib/rest-alert';
import {
  formatSet,
  formatSetWithUnit,
  parseDuration,
  parseNumber,
  setFields,
  setLabels,
  tagTitles,
} from '@/lib/set-format';
import { formatDuration, fromDisplayWeight, toDisplayWeight } from '@/lib/units';

type Entry = WorkoutDetail['exercises'][number];

/** Small enough to sit beside Rest and Note without moving the sets. */
const FIGURE_WIDTH = 28;
const FIGURE_HEIGHT = 56;

type Props = {
  workout: WorkoutDetail;
  entry: Entry;
  index: number;
  supersetLabel?: string;
  previous: WorkoutSet[];
  /** The best set from earlier workouts, scored; a set that beats it is a record. */
  earlierBest: number | null;
  /** What to try next, from earlier workouts. */
  target: Suggestion | null;
  settings: Settings;
  /** Finished workouts are edited without the rest timer. */
  live: boolean;
};

export const restChoices = [0, 30, 60, 90, 120, 150, 180, 240, 300];

export function restTitle(seconds: number) {
  return seconds === 0 ? 'Off' : formatDuration(seconds);
}

export function WorkoutExercise({
  workout,
  entry,
  index,
  supersetLabel,
  previous,
  earlierBest,
  target,
  settings,
  live,
}: Props) {
  const db = useSQLiteContext();
  const c = useColors();
  const [noteOpen, setNoteOpen] = useState(entry.notes !== '');
  const kind = entry.exercise.kind;
  const labels = setLabels(entry.sets);
  const matches = matchPrevious(entry.sets, previous);
  const recordId = recordSetId(entry.sets, earlierBest, kind);
  const others = workout.exercises.filter((e) => e.id !== entry.id);
  const defaultRest = entry.exercise.rest_seconds ?? settings.default_rest_seconds;
  const rest = entry.rest_seconds ?? defaultRest;
  const toFill = live && target ? setsToFill(entry.sets, target) : [];
  const worked = exerciseMuscles(entry.exercise.name, entry.exercise.muscle);
  const weighed = setFields(entry.exercise, entry.sets).includes('weight');

  const restAfter = () => {
    if (!entry.superset_id) return rest;
    const group = workout.exercises.filter((e) => e.superset_id === entry.superset_id);
    return group.at(-1)?.id === entry.id ? rest : 0;
  };

  const actions: MenuProps['actions'] = [
    {
      title: 'Progress',
      icon: { ios: 'chart.bar', android: 'bar_chart' },
      onPress: () => router.push({ pathname: '/exercise/[id]', params: { id: entry.exercise_id } }),
    },
    noteOpen && {
      title: 'Remove Note',
      icon: { ios: 'note.text', android: 'sticky_note_2' },
      onPress: () => {
        updateWorkoutExercise(db, entry.id, { notes: '' });
        setNoteOpen(false);
      },
    },
    others.length > 0 && {
      title: 'Superset With',
      icon: { ios: 'link', android: 'link' },
      actions: others.map((o) => ({
        title: o.exercise.name,
        selected: !!entry.superset_id && o.superset_id === entry.superset_id,
        onPress: () => {
          const group = entry.superset_id
            ? workout.exercises.filter((e) => e.superset_id === entry.superset_id).map((e) => e.id)
            : [entry.id];
          createSuperset(db, [...group, o.id]);
        },
      })),
    },
    !!entry.superset_id && {
      title: 'Remove From Superset',
      icon: { ios: 'link.badge.plus', android: 'link_off' },
      onPress: () => leaveSuperset(db, entry.id),
    },
    {
      title: 'Replace Exercise',
      icon: { ios: 'arrow.left.arrow.right', android: 'swap_horiz' },
      onPress: () =>
        pickExercises(
          ([exerciseId]) => exerciseId && updateWorkoutExercise(db, entry.id, { exercise_id: exerciseId }),
          { single: true, replacing: entry.exercise_id },
        ),
    },
    {
      title: 'Remove Exercise',
      icon: { ios: 'trash', android: 'delete' },
      destructive: true,
      onPress: () => removeWorkoutExercise(db, entry.id),
    },
  ];

  const restActions: MenuProps['actions'] = [
    {
      title: `Default (${restTitle(defaultRest)})`,
      selected: entry.rest_seconds == null,
      onPress: () => updateWorkoutExercise(db, entry.id, { rest_seconds: null }),
    },
    ...restChoices.map((s) => ({
      title: restTitle(s),
      selected: entry.rest_seconds === s,
      onPress: () => updateWorkoutExercise(db, entry.id, { rest_seconds: s }),
    })),
  ];

  return (
    <Animated.View
      // Fades in once what's below has slid out of its way.
      entering={FadeIn.delay(200).duration(220)}
      exiting={FadeOut.duration(160)}
      layout={LinearTransition.duration(220)}>
      <ReorderHandle index={index}>
        <Menu actions={actions} title={entry.exercise.name} fill>
          <View style={styles.header}>
            {supersetLabel && (
              <View style={[styles.badge, { backgroundColor: c.accentTint }]}>
                <Text style={[styles.badgeText, { color: c.accent }]}>{supersetLabel}</Text>
              </View>
            )}
            <Text style={[styles.name, { color: c.accent }]} numberOfLines={2}>
              {entry.exercise.name}
            </Text>
            <Icon ios="ellipsis" android="more_horiz" color={c.textSecondary} />
          </View>
        </Menu>
      </ReorderHandle>

      {(live || !noteOpen) && (
        <View style={styles.chips}>
          {live && (
            <Menu actions={restActions} title="Rest Timer">
              <Chip title={`Rest ${restTitle(rest)}`} selected={false} lead={{ ios: 'timer', android: 'timer' }} />
            </Menu>
          )}
          {!noteOpen && (
            <Chip
              title="Note"
              selected={false}
              lead={{ ios: 'note.text', android: 'sticky_note_2' }}
              onPress={() => setNoteOpen(true)}
            />
          )}
          {live && worked.length > 0 && (
            <BodyFigure worked={worked} width={FIGURE_WIDTH} height={FIGURE_HEIGHT} style={styles.figure} />
          )}
        </View>
      )}

      {noteOpen && (
        <View style={styles.noteRow}>
          <Icon ios="note.text" android="sticky_note_2" size={18} color={c.textSecondary} />
          <TextInput
            defaultValue={entry.notes}
            placeholder="Note"
            placeholderTextColor={c.textSecondary}
            multiline
            autoFocus={entry.notes === ''}
            onChangeText={(notes) => updateWorkoutExercise(db, entry.id, { notes })}
            style={[styles.note, { color: c.text }]}
          />
        </View>
      )}

      <View style={styles.row}>
        <Text style={[styles.column, styles.setCol, { color: c.textSecondary }]}>SET</Text>
        <Text style={[styles.column, styles.prevCol, { color: c.textSecondary }]}>PREVIOUS</Text>
        {kind === 'duration' ? (
          <Text style={[styles.column, styles.timeCol, { color: c.textSecondary }]}>TIME</Text>
        ) : (
          <>
            {weighed && (
              <Text style={[styles.column, styles.valueCol, { color: c.textSecondary }]}>
                {kind === 'bodyweight_reps' ? `+${settings.unit.toUpperCase()}` : settings.unit.toUpperCase()}
              </Text>
            )}
            <Text style={[styles.column, styles.valueCol, { color: c.textSecondary }]}>REPS</Text>
          </>
        )}
        <View style={styles.checkCol}>
          <Icon ios="checkmark" android="check" size={15} color={c.textSecondary} />
        </View>
      </View>

      {entry.sets.map((set, i) => (
        <Animated.View key={set.id} layout={LinearTransition.duration(200)}>
          <SetRow
            set={set}
            label={labels[i]}
            kind={kind}
            weighed={weighed}
            previous={matches.get(set.id)}
            record={set.id === recordId}
            settings={settings}
            onCompleted={async () => {
              const seconds = restAfter();
              if (!live || seconds <= 0) return;
              await startRest(db, workout.id, seconds);
              scheduleRestAlert(Date.now() + seconds * 1000);
            }}
          />
          {target && set.id === toFill[0] && (
            <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)}>
              <Pressable
                accessibilityRole="button"
                hitSlop={spacing.sm}
                onPress={() => {
                  Haptics.selectionAsync();
                  fillSets(db, toFill, target);
                }}
                style={styles.hint}>
                <Text style={[styles.hintText, { color: c.textSecondary }]}>
                  <Text style={[styles.hintTry, { color: c.accent }]}>
                    Try {formatSetWithUnit(target, kind, settings.unit)}
                  </Text>
                  {` · ${target.why}`}
                </Text>
              </Pressable>
            </Animated.View>
          )}
        </Animated.View>
      ))}

      <Animated.View layout={LinearTransition.duration(200)}>
        <Button
          title="Add Set"
          variant="neutral"
          size="small"
          onPress={() => addSet(db, entry.id)}
          style={styles.addSet}
        />
      </Animated.View>
    </Animated.View>
  );
}

function SetRow({
  set,
  label,
  kind,
  weighed,
  previous,
  record,
  settings,
  onCompleted,
}: {
  set: WorkoutSet;
  label: string;
  kind: ExerciseKind;
  /** It has a weight field: see `setFields`. */
  weighed: boolean;
  previous?: WorkoutSet;
  /** This set beats every earlier workout. */
  record: boolean;
  settings: Settings;
  onCompleted: () => void;
}) {
  const db = useSQLiteContext();
  const c = useColors();
  const { unit } = settings;
  const done = set.completed_at != null;
  const weightText = (kg: number | null) => (kg == null ? '' : String(toDisplayWeight(kg, unit)));

  const tagActions: MenuAction[] = [
    ...(['warmup', 'normal', 'drop', 'failure'] as SetTag[]).map((tag) => ({
      title: tagTitles[tag],
      selected: set.tag === tag,
      onPress: () => updateSet(db, set.id, { tag }),
    })),
    {
      title: 'RPE',
      value: set.rpe != null ? String(set.rpe) : undefined,
      actions: [
        ...[6, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((rpe) => ({
          title: String(rpe),
          selected: set.rpe === rpe,
          onPress: () => updateSet(db, set.id, { rpe }),
        })),
        ...(set.rpe != null ? [{ title: 'Clear', onPress: () => updateSet(db, set.id, { rpe: null }) }] : []),
      ],
    },
    {
      title: 'Delete Set',
      icon: { ios: 'trash', android: 'delete' },
      destructive: true,
      onPress: () => deleteSet(db, set.id),
    },
  ];

  const toggle = async () => {
    if (done) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await uncompleteSet(db, set.id);
      return;
    }
    const filled = {
      weight_kg: set.weight_kg ?? previous?.weight_kg ?? null,
      reps: set.reps ?? previous?.reps ?? null,
      seconds: set.seconds ?? previous?.seconds ?? null,
    };
    const missing = kind === 'duration' ? filled.seconds == null : filled.reps == null;
    if (missing) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    Keyboard.dismiss();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid);
    await completeSet(db, set.id, filled);
    onCompleted();
  };

  // Fields sit on the page here, so they take the raised surface.
  const field = !done && { backgroundColor: c.surface };
  const labelColor = set.tag === 'normal' ? c.text : set.tag === 'warmup' ? c.textSecondary : c.accent;

  return (
    <SwipeToDelete background={c.background} onDelete={() => deleteSet(db, set.id)}>
      <View style={[styles.row, styles.setRow]}>
        {done && (
          <Animated.View
            entering={FadeIn.duration(180)}
            exiting={FadeOut.duration(140)}
            style={[StyleSheet.absoluteFill, { backgroundColor: c.accentTint }]}
          />
        )}
        <View style={styles.setCol}>
          <Menu actions={tagActions} title={`Set ${label}`}>
            <View style={[styles.setLabel, !done && { backgroundColor: c.surface }]}>
              <Text style={[styles.setLabelText, { color: labelColor }]}>{label}</Text>
              {record ? (
                <Text style={[styles.record, { color: c.onAccent, backgroundColor: c.accentFill }]}>PR</Text>
              ) : (
                set.rpe != null && <Text style={[styles.rpe, { color: c.textSecondary }]}>@{set.rpe}</Text>
              )}
            </View>
          </Menu>
        </View>

        <Pressable
          style={styles.prevCol}
          disabled={!previous || done}
          onPress={() =>
            previous &&
            updateSet(db, set.id, { weight_kg: previous.weight_kg, reps: previous.reps, seconds: previous.seconds })
          }>
          <Text style={[styles.previous, { color: c.textSecondary }]} numberOfLines={1}>
            {previous ? formatSet(previous, kind, unit) : '–'}
          </Text>
        </Pressable>

        {kind === 'duration' ? (
          <SetInput
            id={`${set.id}:time`}
            kind="time"
            unit={unit}
            value={set.seconds == null ? '' : formatDuration(set.seconds)}
            placeholder={previous?.seconds != null ? formatDuration(previous.seconds) : ''}
            done={done}
            onChange={(t) => updateSet(db, set.id, { seconds: parseDuration(t) })}
            style={[styles.timeCol, styles.field, field]}
          />
        ) : (
          <>
            {weighed && (
              <SetInput
                id={`${set.id}:weight`}
                kind="weight"
                unit={unit}
                signed={kind === 'bodyweight_reps'}
                value={weightText(set.weight_kg)}
                placeholder={previous?.weight_kg != null ? weightText(previous.weight_kg) : ''}
                done={done}
                onChange={(t) => {
                  const value = parseNumber(t);
                  updateSet(db, set.id, { weight_kg: value == null ? null : fromDisplayWeight(value, unit) });
                }}
                style={[styles.valueCol, styles.field, field]}
              />
            )}
            <SetInput
              id={`${set.id}:reps`}
              kind="reps"
              unit={unit}
              value={set.reps == null ? '' : String(set.reps)}
              placeholder={previous?.reps != null ? String(previous.reps) : ''}
              done={done}
              onChange={(t) => {
                const value = parseNumber(t);
                updateSet(db, set.id, { reps: value == null ? null : Math.round(value) });
              }}
              style={[styles.valueCol, styles.field, field]}
            />
          </>
        )}

        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: done }}
          onPress={toggle}
          hitSlop={8}
          style={[styles.checkCol, styles.check, { backgroundColor: c.surface }]}>
          {done && (
            <Animated.View
              entering={FadeIn.duration(120)}
              style={[StyleSheet.absoluteFill, styles.checkFill, { backgroundColor: c.accentFill }]}
            />
          )}
          <Icon ios="checkmark" android="check" size={16} color={done ? c.onAccent : c.textSecondary} />
        </Pressable>
      </View>
    </SwipeToDelete>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  chips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  figure: { marginLeft: 'auto', marginVertical: -6 },
  badge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  name: { flex: 1, fontSize: 20, fontWeight: '700', letterSpacing: -0.2 },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md },
  note: { flex: 1, fontSize: 15, paddingVertical: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md },
  setRow: { minHeight: 52 },
  column: { fontSize: 12, fontWeight: '600', textAlign: 'center', paddingVertical: spacing.xs },
  setCol: { width: 36, alignItems: 'center' },
  prevCol: { flex: 1 },
  valueCol: { width: 64 },
  timeCol: { width: 136 },
  field: { height: 40 },
  checkCol: { width: 40, alignItems: 'center' },
  check: { height: 40, borderRadius: radius.input, borderCurve: 'continuous', justifyContent: 'center' },
  checkFill: { borderRadius: radius.input, borderCurve: 'continuous' },
  setLabel: {
    minWidth: 36,
    minHeight: 36,
    borderRadius: radius.input,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  record: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    overflow: 'hidden',
  },
  setLabelText: { fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  rpe: { fontSize: 11, fontVariant: ['tabular-nums'] },
  previous: { fontSize: 15, textAlign: 'center', fontVariant: ['tabular-nums'] },
  hint: { alignSelf: 'flex-start', marginLeft: spacing.md + 36 + spacing.sm, paddingBottom: spacing.xs },
  hintText: { fontSize: 14, fontVariant: ['tabular-nums'] },
  hintTry: { fontWeight: '600' },
  addSet: { height: 44, marginHorizontal: spacing.md, marginTop: spacing.sm },
});
