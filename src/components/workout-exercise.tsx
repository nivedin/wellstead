import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';

import { BodyFigure } from '@/components/body/body-figure';
import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import type { useConfirm } from '@/components/confirm';
import { ExerciseTimeline, type TimelineFrame } from '@/components/exercise-timeline';
import { Icon } from '@/components/icon';
import { useKeypad } from '@/components/keypad';
import { Menu, type MenuAction, type MenuProps } from '@/components/menu';
import { PressScale } from '@/components/press-scale';
import { OwnRestDial, restTitle } from '@/components/rest-dial';
import { ReorderHandle } from '@/components/reorder';
import { SetInput } from '@/components/set-input';
import { StopwatchButton, StopwatchTime } from '@/components/set-stopwatch';
import { SavedInput } from '@/components/saved-input';
import { unitAction } from '@/components/unit-action';
import { SwipeToDelete } from '@/components/swipe-to-delete';
import { tapTarget } from '@/components/tap-target';
import { DOCK_ROOM } from '@/components/workout-dock';
import { radius, spacing, useColors } from '@/constants/theme';
import { fillSets } from '@/db/recommend';
import { updateSetting, type Settings } from '@/db/settings';
import { updateExercise } from '@/db/exercises';
import type { SetTag, SetValues, Unit, WorkoutSet } from '@/db/types';
import {
  addSet,
  addWarmupSets,
  carryDown,
  completeSet,
  createSuperset,
  deleteSet,
  leaveSuperset,
  matchPrevious,
  moveWorkoutExercise,
  removeWorkoutExercise,
  restoreSet,
  startRest,
  uncompleteSet,
  updateSet,
  updateWorkoutExercise,
  type WorkoutDetail,
} from '@/db/workouts';
import type { ExerciseTime } from '@/lib/exercise-time';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';
import { platesLine, warmupSets } from '@/lib/plates';
import { exerciseMuscles } from '@/lib/muscle-progress';
import { recordSetId } from '@/lib/progress';
import { setsToFill, type Suggestion } from '@/lib/progression';
import { cancelRestAlert, scheduleRestAlert } from '@/lib/rest-alert';
import { openHowTo, replaceExercise, ticked } from '@/lib/set-log';
import {
  formatSet,
  formatSetWithUnit,
  hasValues,
  isAssisted,
  parseDuration,
  parseNumber,
  setFields,
  setLabels,
  tagTitles,
  weightFieldText,
  weightFromField,
} from '@/lib/set-format';
import { startStopwatch, stopStopwatch, useStopwatch } from '@/lib/stopwatch';
import { offerUndo } from '@/lib/undo';
import { formatDuration, formatHoursMinutes } from '@/lib/units';
import { restAfter } from '@/lib/rest-after';
import { focusOn } from '@/lib/workout-focus';

type Entry = WorkoutDetail['exercises'][number];

/** A share under a minute still reads as one, never as nothing at all. */
const tookFor = (time: ExerciseTime) => formatHoursMinutes(Math.max(time.seconds, 60));

/** The set number's button. */
const LABEL = 36;

/** Small enough to sit beside Rest and Note without moving the sets. */
const FIGURE_WIDTH = 28;
const FIGURE_HEIGHT = 56;

type Props = {
  workout: WorkoutDetail;
  entry: Entry;
  index: number;
  /** The set to do next, when it's one of these. */
  next: string | null;
  supersetLabel?: string;
  /** How long it has taken so far and when, from its checked sets (`exerciseTimes`). */
  time?: ExerciseTime;
  /** The workout its time is drawn against. */
  frame: TimelineFrame;
  previous: WorkoutSet[];
  /** The best set from earlier workouts, scored; a set that beats it is a record. */
  earlierBest: number | null;
  /** What to try next, from earlier workouts. */
  target: Suggestion | null;
  settings: Settings;
  /** Finished workouts are edited without the rest timer, and hold only done sets, so there's nothing to check. */
  live: boolean;
  /** The screen's confirmation sheet. */
  confirm: ReturnType<typeof useConfirm>[0];
  /** Puts Move Up and Move Down in the menu: with a screen reader on, there's no dragging to reorder. */
  moveInMenu: boolean;
};

export function WorkoutExercise({
  workout,
  entry,
  index,
  next,
  supersetLabel,
  time,
  frame,
  previous,
  earlierBest,
  target,
  settings,
  live,
  confirm,
  moveInMenu,
}: Props) {
  const db = useSQLiteContext();
  const c = useColors();
  const [noteOpen, setNoteOpen] = useState(entry.notes !== '');
  const [restOpen, setRestOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const kind = entry.exercise.kind;
  const assisted = isAssisted(entry.exercise);
  const logged = entry.sets.filter((s) => s.completed_at != null).length;
  const labels = setLabels(entry.sets);
  const matches = matchPrevious(entry.sets, previous);
  const recordId = recordSetId(entry.sets, earlierBest, kind);
  const others = workout.exercises.filter((e) => e.id !== entry.id);
  const defaultRest = entry.exercise.rest_seconds ?? settings.default_rest_seconds;
  const rest = entry.rest_seconds ?? defaultRest;
  const toFill = live && target ? setsToFill(entry.sets, target) : [];
  const worked = exerciseMuscles(entry.exercise.name, entry.exercise.muscle);
  const weighed = setFields(entry.exercise, entry.sets).includes('weight');
  // One machine can be marked in the other unit from the rest of the gym.
  const unit = entry.exercise.unit ?? settings.unit;
  // Warm-ups lead up to the first working set, at the weight it has or will take from last time.
  const firstWorking = entry.sets.find((s) => s.tag === 'normal' || s.tag === 'failure');
  const workingKg = firstWorking && (firstWorking.weight_kg ?? matches.get(firstWorking.id)?.weight_kg);
  const warmups =
    live && kind === 'weight_reps' && workingKg && !entry.sets.some((s) => s.tag === 'warmup')
      ? warmupSets(entry.exercise, workingKg, unit)
      : [];

  // Throws away what's been logged for this exercise, so it asks first when there is any.
  const remove = async () => {
    const title = `Remove “${entry.exercise.name}”?`;
    if (logged > 0 && !(await confirm({ title, action: 'Remove Exercise' }))) return;
    removeWorkoutExercise(db, entry.id);
  };

  const howTo = () => openHowTo(entry.exercise_id);

  const actions: MenuProps['actions'] = [
    {
      title: 'How To',
      icon: { ios: 'figure.strengthtraining.traditional', android: 'fitness_center' },
      onPress: howTo,
    },
    warmups.length > 0 && {
      title: 'Add Warm-up Sets',
      icon: { ios: 'flame', android: 'local_fire_department' },
      onPress: () => {
        Haptics.selectionAsync();
        addWarmupSets(db, entry.id, warmups);
      },
    },
    weighed &&
      unitAction(entry.exercise.unit, settings.unit, (unit) => updateExercise(db, entry.exercise_id, { unit })),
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
        onPress: () => createSuperset(db, [entry.id, o.id]),
      })),
    },
    !!entry.superset_id && {
      title: 'Remove From Superset',
      icon: { ios: 'link.badge.plus', android: 'link_off' },
      onPress: () => leaveSuperset(db, entry.id),
    },
    moveInMenu &&
      index > 0 && {
        title: 'Move Up',
        icon: { ios: 'arrow.up', android: 'arrow_upward' },
        onPress: () => moveWorkoutExercise(db, entry.id, index - 1),
      },
    moveInMenu &&
      index < workout.exercises.length - 1 && {
        title: 'Move Down',
        icon: { ios: 'arrow.down', android: 'arrow_downward' },
        onPress: () => moveWorkoutExercise(db, entry.id, index + 1),
      },
    {
      title: 'Replace Exercise',
      icon: { ios: 'arrow.left.arrow.right', android: 'swap_horiz' },
      onPress: () => replaceExercise(db, workout, entry, confirm),
    },
    live && {
      title: 'Show One at a Time',
      icon: { ios: 'rectangle.portrait', android: 'crop_portrait' },
      onPress: () => {
        Haptics.selectionAsync();
        // It opens on this exercise while there's a set of it to do.
        if (logged < entry.sets.length) focusOn(workout.id, entry.id);
        updateSetting(db, 'workout_view', 'one');
      },
    },
    {
      title: 'Remove Exercise',
      icon: { ios: 'trash', android: 'delete' },
      destructive: true,
      onPress: remove,
    },
  ];

  return (
    <Animated.View
      // Fades in once what's below has slid out of its way.
      entering={fadeIn(220).delay(200)}
      exiting={fadeOut(160)}
      layout={LinearTransition.duration(220)}>
      <ReorderHandle index={index}>
        <Menu actions={actions} title={entry.exercise.name} fill>
          <View style={styles.header}>
            {supersetLabel && (
              <View style={[styles.badge, { backgroundColor: c.accentTint }]}>
                <Text style={[styles.badgeText, { color: c.accent }]}>{supersetLabel}</Text>
              </View>
            )}
            <Text maxFontSizeMultiplier={1.8} style={[styles.name, { color: c.accent }]} numberOfLines={2}>
              {entry.exercise.name}
            </Text>
            {time && (
              <PressScale
                accessibilityRole="button"
                accessibilityLabel={`Took ${tookFor(time)}`}
                accessibilityState={{ expanded: timeOpen }}
                hitSlop={8}
                scale={0.95}
                onPress={() => {
                  Haptics.selectionAsync();
                  setTimeOpen(!timeOpen);
                }}>
                <View style={[styles.took, { backgroundColor: timeOpen ? c.accentTint : c.surface }]}>
                  <Text
                    style={[styles.tookText, { color: timeOpen ? c.onTint : c.textSecondary }]}
                    maxFontSizeMultiplier={MAX_TEXT_SCALE}>
                    {tookFor(time)}
                  </Text>
                  <Icon
                    ios={timeOpen ? 'chevron.up' : 'chevron.down'}
                    android={timeOpen ? 'expand_less' : 'expand_more'}
                    size={11}
                    weight="semibold"
                    color={timeOpen ? c.onTint : c.textSecondary}
                  />
                </View>
              </PressScale>
            )}
            <Icon ios="ellipsis" android="more_horiz" color={c.textSecondary} />
          </View>
        </Menu>
      </ReorderHandle>

      {time && timeOpen && (
        <Animated.View entering={fadeIn(180)} exiting={fadeOut(120)} style={styles.timeline}>
          <ExerciseTimeline time={time} frame={frame} />
        </Animated.View>
      )}

      {(live || !noteOpen) && (
        <View style={styles.chips}>
          {live && (
            <Chip
              title={`Rest ${restTitle(rest)}`}
              selected={false}
              lead={{ ios: 'timer', android: 'timer' }}
              maxFontSizeMultiplier={MAX_TEXT_SCALE}
              onPress={() => setRestOpen(true)}
            />
          )}
          {!noteOpen && (
            <Chip
              title="Note"
              selected={false}
              lead={{ ios: 'note.text', android: 'sticky_note_2' }}
              maxFontSizeMultiplier={MAX_TEXT_SCALE}
              onPress={() => setNoteOpen(true)}
            />
          )}
          {live && worked.length > 0 && (
            <PressScale
              accessibilityRole="button"
              accessibilityLabel={`How To, ${entry.exercise.name}`}
              // The figure is narrow; this makes it a 44-point target.
              hitSlop={{ left: 8, right: 8 }}
              scale={0.92}
              onPress={howTo}
              style={styles.figure}>
              <BodyFigure worked={worked} width={FIGURE_WIDTH} height={FIGURE_HEIGHT} />
            </PressScale>
          )}
        </View>
      )}

      {noteOpen && (
        <View style={styles.noteRow}>
          <Icon ios="note.text" android="sticky_note_2" size={18} color={c.textSecondary} />
          <SavedInput
            value={entry.notes}
            placeholder="Note"
            placeholderTextColor={c.textSecondary}
            multiline
            autoFocus={entry.notes === ''}
            onSave={(notes) => updateWorkoutExercise(db, entry.id, { notes })}
            style={[styles.note, { color: c.text }]}
          />
        </View>
      )}

      <View style={styles.row}>
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.column, styles.setCol, { color: c.textSecondary }]}>
          SET
        </Text>
        <Text
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          style={[styles.column, styles.prevCol, { color: c.textSecondary }]}>
          PREVIOUS
        </Text>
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
                {/* Weight a machine takes off, weight added to the body, or the weight itself. */}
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
        {live && (
          <View style={styles.checkCol}>
            <Icon ios="checkmark" android="check" size={15} color={c.textSecondary} />
          </View>
        )}
      </View>

      {entry.sets.map((set, i) => (
        <Animated.View key={set.id} layout={LinearTransition.duration(200)}>
          <SetRow
            set={set}
            label={labels[i]}
            exercise={entry.exercise}
            weighed={weighed}
            next={set.id === next}
            previous={matches.get(set.id)}
            record={set.id === recordId}
            unit={unit}
            live={live}
            onCompleted={async () => {
              const seconds = restAfter(workout, entry, settings.default_rest_seconds);
              if (seconds > 0) scheduleRestAlert(await startRest(db, workout.id, seconds));
            }}
          />
          {target && set.id === toFill[0] && (
            <Animated.View entering={fadeIn(180)} exiting={fadeOut(140)}>
              <Pressable
                accessibilityRole="button"
                hitSlop={spacing.sm}
                onPress={() => {
                  Haptics.selectionAsync();
                  fillSets(db, toFill, target);
                }}
                style={styles.hint}>
                <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.hintText, { color: c.textSecondary }]}>
                  <Text style={[styles.hintTry, { color: c.accent }]}>Try {formatSetWithUnit(target, kind, unit)}</Text>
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
      <OwnRestDial
        visible={restOpen}
        onClose={() => setRestOpen(false)}
        own={entry.rest_seconds}
        fallback={defaultRest}
        onChange={(rest_seconds) => updateWorkoutExercise(db, entry.id, { rest_seconds })}
      />
    </Animated.View>
  );
}

function SetRow({
  set,
  label,
  exercise,
  weighed,
  next,
  previous,
  record,
  unit,
  live,
  onCompleted,
}: {
  set: WorkoutSet;
  label: string;
  exercise: Entry['exercise'];
  /** It has a weight field: see `setFields`. */
  weighed: boolean;
  /** The set to do next, which stands out and is what the large button logs. */
  next: boolean;
  previous?: WorkoutSet;
  /** This set beats every earlier workout. */
  record: boolean;
  /** The unit this exercise's weights are shown and typed in. */
  unit: Unit;
  /** A finished workout's sets are all done, so they have no check. */
  live: boolean;
  onCompleted: () => void;
}) {
  const db = useSQLiteContext();
  const c = useColors();
  const keypad = useKeypad();
  const kind = exercise.kind;
  // Its weight is help from a machine.
  const assisted = isAssisted(exercise);
  const done = set.completed_at != null;
  const timing = useStopwatch(set.id);
  const weightText = (kg: number | null) => weightFieldText(kg, unit, assisted);
  // What checking the set logs: empty fields take last time's.
  const filled = {
    weight_kg: set.weight_kg ?? previous?.weight_kg ?? null,
    reps: set.reps ?? previous?.reps ?? null,
    seconds: set.seconds ?? previous?.seconds ?? null,
  };
  const name = `Set ${label}`;

  // What the set held when typing into it began. Once the keypad leaves the set, the sets below
  // that held the same take what was typed (`carryDown`): typed key by key, the values on the way
  // would match sets they shouldn't.
  const typedFrom = useRef<SetValues | null>(null);
  const typing = keypad.active?.id.startsWith(`${set.id}:`) ?? false;
  const startTyping = () => {
    typedFrom.current ??= { weight_kg: set.weight_kg, reps: set.reps, seconds: set.seconds };
  };
  useEffect(() => {
    if (typing || !typedFrom.current) return;
    carryDown(db, set.id, typedFrom.current);
    typedFrom.current = null;
  }, [typing, db, set.id]);

  // It comes into view by itself, once the row done before it has settled.
  const row = useRef<ComponentRef<typeof View>>(null);
  const { reveal } = keypad;
  useEffect(() => {
    if (!next) return;
    const timer = setTimeout(() => reveal(row.current, DOCK_ROOM), 260);
    return () => clearTimeout(timer);
  }, [next, reveal]);

  // Gone at once, with a few seconds to take it back.
  const remove = () => {
    stopStopwatch(set.id);
    deleteSet(db, set.id);
    offerUndo(() => restoreSet(db, set.id));
  };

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
      onPress: remove,
    },
  ];

  // Stopping logs the time it ran and checks the set. Under a second in, it was a slip: nothing is logged.
  const stopTiming = async () => {
    const seconds = stopStopwatch(set.id);
    if (seconds == null) return;
    keypad.close();
    ticked();
    await updateSet(db, set.id, { seconds });
    await completeSet(db, set.id, filled);
    onCompleted();
  };

  const toggle = async () => {
    if (timing != null) return stopTiming();
    if (!done && !hasValues(filled, kind)) {
      // Nothing to log yet: straight to the field that's missing.
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      keypad.activate(`${set.id}:${kind === 'duration' ? 'time' : 'reps'}`);
      return;
    }
    keypad.close();
    if (done) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      if (await uncompleteSet(db, set.id)) cancelRestAlert();
      return;
    }
    Keyboard.dismiss();
    ticked();
    await completeSet(db, set.id, filled);
    onCompleted();
  };

  // Fields sit on the page here, so they take the raised surface, and the next set's, which has it, the one inset in it.
  const raised = next ? c.inset : c.surface;
  const field = !done && { backgroundColor: raised };
  const labelColor = next ? c.accent : set.tag === 'normal' ? c.text : set.tag === 'warmup' ? c.textSecondary : c.accent;

  return (
    <SwipeToDelete background={c.background} onDelete={remove}>
      <View ref={row} style={[styles.row, styles.setRow, next && styles.nextRow]}>
        {next && (
          <Animated.View
            entering={fadeIn(200)}
            exiting={fadeOut(140)}
            style={[styles.next, { backgroundColor: c.surface, borderColor: c.accent }]}
          />
        )}
        {done && (
          <Animated.View
            entering={fadeIn(180)}
            exiting={fadeOut(140)}
            style={[StyleSheet.absoluteFill, { backgroundColor: c.accentTint }]}
          />
        )}
        <View style={styles.setCol}>
          <Menu
            actions={tagActions}
            title={name}
            label={[
              name,
              set.tag !== 'normal' && tagTitles[set.tag],
              record && 'PR',
              set.rpe != null && `RPE ${set.rpe}`,
            ]
              .filter(Boolean)
              .join(', ')}>
            <View style={styles.setTarget}>
              {/* Always a colour: on Android a background taken away and put back returns with square corners. */}
              <View style={[styles.setLabel, { backgroundColor: done || next ? 'transparent' : c.surface }]}>
                <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.setLabelText, { color: labelColor }]}>
                  {label}
                </Text>
                {record ? (
                  <Text
                    maxFontSizeMultiplier={MAX_TEXT_SCALE}
                    style={[styles.record, { color: c.onAccent, backgroundColor: c.accentFill }]}>
                    PR
                  </Text>
                ) : (
                  set.rpe != null && (
                    <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.rpe, { color: c.textSecondary }]}>
                      @{set.rpe}
                    </Text>
                  )
                )}
              </View>
            </View>
          </Menu>
        </View>

        <Pressable
          style={styles.prevCell}
          disabled={!previous || done}
          accessibilityRole="button"
          accessibilityLabel={`Previous, ${previous ? formatSetWithUnit(previous, kind, unit) : 'none'}`}
          onPress={async () => {
            if (!previous) return;
            // It writes over what's typed, so it's felt.
            Haptics.selectionAsync();
            const before = { weight_kg: set.weight_kg, reps: set.reps, seconds: set.seconds };
            await updateSet(db, set.id, { weight_kg: previous.weight_kg, reps: previous.reps, seconds: previous.seconds });
            carryDown(db, set.id, before);
          }}>
          <Text
            maxFontSizeMultiplier={MAX_TEXT_SCALE}
            numberOfLines={1}
            style={[styles.previous, { color: c.textSecondary }]}>
            {previous ? formatSet(previous, kind, unit) : '–'}
          </Text>
        </Pressable>

        {kind === 'duration' ? (
          <View style={[styles.timeCol, styles.timeRow]}>
            {timing != null ? (
              <StopwatchTime startedAt={timing} style={styles.time} />
            ) : (
              <SetInput
                id={`${set.id}:time`}
                kind="time"
                unit={unit}
                value={set.seconds == null ? '' : formatDuration(set.seconds)}
                placeholder={previous?.seconds != null ? formatDuration(previous.seconds) : ''}
                done={done}
                next={next}
                onChange={(t) => {
                  startTyping();
                  updateSet(db, set.id, { seconds: parseDuration(t) });
                }}
                style={[styles.time, styles.field, next && styles.nextField, field]}
              />
            )}
            {live && !done && (
              <StopwatchButton
                running={timing != null}
                onPress={() => {
                  if (timing != null) return stopTiming();
                  keypad.close();
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  startStopwatch(set.id, filled.seconds, exercise.name);
                }}
              />
            )}
          </View>
        ) : (
          <>
            {weighed && (
              <SetInput
                id={`${set.id}:weight`}
                kind="weight"
                unit={unit}
                signed={kind === 'bodyweight_reps' && !assisted}
                value={weightText(set.weight_kg)}
                placeholder={weightText(previous?.weight_kg ?? null)}
                // An empty field takes last time's weight, so that's what gets loaded.
                note={(text) =>
                  platesLine(exercise, parseNumber(text || weightText(previous?.weight_kg ?? null)), unit)
                }
                done={done}
                next={next}
                onChange={(t) => {
                  startTyping();
                  updateSet(db, set.id, { weight_kg: weightFromField(t, unit, assisted) });
                }}
                style={[styles.valueCol, styles.field, next && styles.nextField, field]}
              />
            )}
            <SetInput
              id={`${set.id}:reps`}
              kind="reps"
              unit={unit}
              value={set.reps == null ? '' : String(set.reps)}
              placeholder={previous?.reps != null ? String(previous.reps) : ''}
              done={done}
              next={next}
              onChange={(t) => {
                startTyping();
                const value = parseNumber(t);
                updateSet(db, set.id, { reps: value == null ? null : Math.round(value) });
              }}
              style={[styles.valueCol, styles.field, next && styles.nextField, field]}
            />
          </>
        )}

        {live && (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            accessibilityLabel={hasValues(filled, kind) ? `${name}, ${formatSetWithUnit(filled, kind, unit)}` : name}
            // Its own press decides what the keypad does, as a field's does.
            onPressIn={keypad.touchField}
            onPress={toggle}
            hitSlop={8}
            style={[styles.checkCol, styles.check, { backgroundColor: raised }]}>
            {done && (
              <Animated.View
                entering={fadeIn(120)}
                style={[StyleSheet.absoluteFill, styles.checkFill, { backgroundColor: c.accentFill }]}
              />
            )}
            <Icon ios="checkmark" android="check" size={16} color={done ? c.onAccent : c.textSecondary} />
          </Pressable>
        )}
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
  took: {
    minHeight: 28,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tookText: { fontSize: 15, fontWeight: '500', fontVariant: ['tabular-nums'] },
  timeline: { paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md },
  note: { flex: 1, fontSize: 15, paddingVertical: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md },
  setRow: { minHeight: 52 },
  nextRow: { minHeight: 60 },
  // Around the row's columns, which stay in line with the rest.
  next: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: spacing.sm,
    right: spacing.sm,
    borderRadius: radius.group,
    borderCurve: 'continuous',
    borderWidth: 1.5,
  },
  column: { fontSize: 12, fontWeight: '600', textAlign: 'center', paddingVertical: spacing.xs },
  setCol: { width: LABEL, alignItems: 'center' },
  prevCol: { flex: 1 },
  // As tall as the row, so the whole cell takes the tap.
  prevCell: { flex: 1, alignSelf: 'stretch', justifyContent: 'center' },
  valueCol: { width: 64 },
  timeCol: { width: 136 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  time: { flex: 1 },
  field: { height: 40 },
  nextField: { height: 44 },
  checkCol: { width: 40, alignItems: 'center' },
  check: { height: 40, borderRadius: radius.input, borderCurve: 'continuous', justifyContent: 'center' },
  checkFill: { borderRadius: radius.input, borderCurve: 'continuous' },
  setTarget: tapTarget(LABEL),
  setLabel: {
    minWidth: LABEL,
    minHeight: LABEL,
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
  hint: { alignSelf: 'flex-start', marginLeft: spacing.md + LABEL + spacing.sm, paddingBottom: spacing.xs },
  hintText: { fontSize: 14, fontVariant: ['tabular-nums'] },
  hintTry: { fontWeight: '600' },
  addSet: { height: 44, marginHorizontal: spacing.md, marginTop: spacing.sm },
});
