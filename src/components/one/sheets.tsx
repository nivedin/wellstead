import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { LayoutAnimationConfig, LinearTransition } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { PressScale } from '@/components/press-scale';
import { Sheet } from '@/components/sheet';
import { UndoAt } from '@/components/undo';
import type { SetValues, Unit, WorkoutSet } from '@/db/types';
import { addSet, deleteSet, restoreSet, uncompleteSet, type WorkoutDetail } from '@/db/workouts';
import { MAX_TEXT_SCALE, type FieldKind } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';
import type { Entry } from '@/lib/one/now';
import { fieldText, filledFrom } from '@/lib/one/values';
import { setTitle } from '@/lib/one/words';
import { formatSetWithUnit, formatToDoWithUnit, hasValues, setFields, setLabels } from '@/lib/set-format';
import { stopStopwatch } from '@/lib/stopwatch';
import { stepBy } from '@/lib/table/words';
import { offerUndo } from '@/lib/undo';

import { useRepeat } from './controls';
import { usePaper } from './paper';
import { useDraft } from './use-draft';

type Base = { visible: boolean; onClose: () => void; onClosed?: () => void };

function OneSheet({ children, done = 'Done', undo, ...sheet }: Base & { children: ReactNode; done?: string; undo?: boolean }) {
  const paper = usePaper();
  return (
    <Sheet
      {...sheet}
      footer={
        <View style={styles.footer}>
          {undo && <UndoAt bottom={72} />}
          <PressScale
            scale={0.975}
            onPress={sheet.onClose}
            style={[styles.done, { backgroundColor: paper.quiet }]}>
            <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.doneTitle, { color: paper.ink }]}>
              {done}
            </Text>
          </PressScale>
        </View>
      }>
      <LayoutAnimationConfig skipEntering>
        <View style={styles.list}>{children}</View>
      </LayoutAnimationConfig>
    </Sheet>
  );
}

function AddRow({ title, onPress }: { title: string; onPress: () => void }) {
  const paper = usePaper();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, styles.add, { opacity: pressed ? 0.5 : 1 }]}>
      <Icon ios="plus" android="add" size={20} weight="medium" color={paper.ink} />
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.addTitle, { color: paper.ink }]}>
        {title}
      </Text>
    </Pressable>
  );
}

type SetsProps = Base & {
  entry: Entry;
  unit: Unit;
  /** What an empty set takes from last time. */
  matches: Map<string, WorkoutSet>;
  /** The set it opens on. */
  first: string | null;
};

/** An exercise's sets, to put right: one at a time opens to be changed or taken away. */
export function SetsSheet({ entry, unit, matches, first, ...sheet }: SetsProps) {
  const db = useSQLiteContext();
  const [open, setOpen] = useState(first);
  // Opened again on another set.
  const [shown, setShown] = useState({ first, visible: sheet.visible });
  if (shown.first !== first || shown.visible !== sheet.visible) {
    setShown({ first, visible: sheet.visible });
    if (sheet.visible) setOpen(first);
  }
  const labels = setLabels(entry.sets);

  return (
    <OneSheet {...sheet} undo>
      {entry.sets.map((set, i) => (
        <SetRow
          key={set.id}
          entry={entry}
          set={set}
          label={labels[i]}
          unit={unit}
          previous={matches.get(set.id)}
          open={open === set.id}
          onPress={() => {
            Haptics.selectionAsync();
            setOpen(open === set.id ? null : set.id);
          }}
          onRemove={
            entry.sets.length > 1
              ? () => {
                  Haptics.selectionAsync();
                  stopStopwatch(set.id);
                  setOpen(null);
                  deleteSet(db, set.id);
                  offerUndo(() => restoreSet(db, set.id));
                }
              : undefined
          }
        />
      ))}
      <AddRow
        title="Add Set"
        onPress={async () => {
          Haptics.selectionAsync();
          setOpen(await addSet(db, entry.id));
        }}
      />
    </OneSheet>
  );
}

function SetRow({
  entry,
  set,
  label,
  unit,
  previous,
  open,
  onPress,
  onRemove,
}: {
  entry: Entry;
  set: WorkoutSet;
  label: string;
  unit: Unit;
  previous?: WorkoutSet;
  open: boolean;
  onPress: () => void;
  onRemove?: () => void;
}) {
  const db = useSQLiteContext();
  const paper = usePaper();
  const { patch, newest, edit } = useDraft(set);
  const done = set.completed_at != null;
  // What it would log: last time's where it has none of its own. What's logged is as it was logged.
  const valuesWith = (patch: Partial<SetValues>): SetValues => {
    const own = { weight_kg: set.weight_kg, reps: set.reps, seconds: set.seconds, ...patch };
    return done ? own : filledFrom(own, previous);
  };
  const values = valuesWith(patch);
  const kind = entry.exercise.kind;
  const text = hasValues(values, kind) || values.weight_kg != null ? (done ? formatSetWithUnit : formatToDoWithUnit)(values, kind, unit) : '–';
  const step = (field: FieldKind, direction: 1 | -1) => {
    const next = stepBy(field, valuesWith(newest()), direction, unit, entry.exercise);
    if (!next) return;
    Haptics.selectionAsync();
    edit(next);
  };
  return (
    <Animated.View
      layout={LinearTransition.duration(200)}
      entering={fadeIn(180)}
      exiting={fadeOut(120)}
      style={{ borderBottomColor: paper.line, borderBottomWidth: StyleSheet.hairlineWidth * 2 }}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${setTitle(entry.sets, set)}, ${text}`}
          accessibilityState={{ expanded: open }}
          onPress={onPress}
          style={styles.set}>
          <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.label, { color: paper.dim }]}>
            {label}
          </Text>
          <Text
            maxFontSizeMultiplier={MAX_TEXT_SCALE}
            numberOfLines={1}
            style={[styles.values, { color: done || open ? paper.ink : paper.dim }]}>
            {text}
          </Text>
        </Pressable>
        {open && onRemove ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete ${setTitle(entry.sets, set)}`}
            onPress={onRemove}
            style={({ pressed }) => [styles.side, { opacity: pressed ? 0.5 : 1 }]}>
            <Icon ios="trash" android="delete" size={20} color={paper.dim} />
          </Pressable>
        ) : (
          done && (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: true }}
              accessibilityLabel={setTitle(entry.sets, set)}
              onPress={async () => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                await uncompleteSet(db, set.id);
              }}
              style={({ pressed }) => [styles.side, { opacity: pressed ? 0.5 : 1 }]}>
              <Icon ios="checkmark" android="check" size={18} weight="semibold" color={paper.dim} />
            </Pressable>
          )
        )}
      </View>
      {open && (
        <Animated.View entering={fadeIn(180)} exiting={fadeOut(100)} style={styles.fixes}>
          {setFields(entry.exercise, [...entry.sets, values as WorkoutSet]).map((field) => (
            <Fix
              key={field}
              field={field}
              text={fieldText(field, values, unit, entry.exercise)}
              onStep={(direction) => step(field, direction)}
            />
          ))}
        </Animated.View>
      )}
    </Animated.View>
  );
}

const fixNames: Record<FieldKind, [less: string, more: string]> = {
  weight: ['Less weight', 'More weight'],
  reps: ['One rep less', 'One rep more'],
  time: ['5 seconds less', '5 seconds more'],
};

function Fix({ field, text, onStep }: { field: FieldKind; text: string; onStep: (direction: 1 | -1) => void }) {
  const paper = usePaper();
  return (
    <View style={[styles.fix, { backgroundColor: paper.quiet }]}>
      <FixButton label={fixNames[field][0]} less onStep={() => onStep(-1)} />
      <Text
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        numberOfLines={1}
        adjustsFontSizeToFit
        accessibilityLiveRegion="polite"
        style={[styles.fixText, { color: paper.ink }]}>
        {text}
      </Text>
      <FixButton label={fixNames[field][1]} onStep={() => onStep(1)} />
    </View>
  );
}

function FixButton({ label, less, onStep }: { label: string; less?: boolean; onStep: () => void }) {
  const paper = usePaper();
  const repeat = useRepeat(onStep);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      {...repeat}
      style={({ pressed }) => [styles.fixButton, { opacity: pressed ? 0.5 : 1 }]}>
      <Icon ios={less ? 'minus' : 'plus'} android={less ? 'remove' : 'add'} size={18} weight="semibold" color={paper.ink} />
    </Pressable>
  );
}

type ExercisesProps = Base & {
  workout: WorkoutDetail;
  current: string | null;
  onChoose: (entry: Entry) => void;
  /** Left out where only one is to be chosen. */
  onAdd?: () => void;
};

/** The workout's exercises, to go to one of them. */
export function ExercisesSheet({ workout, current, onChoose, onAdd, ...sheet }: ExercisesProps) {
  const paper = usePaper();
  return (
    <OneSheet {...sheet} done={onAdd ? 'Done' : 'Cancel'}>
      {workout.exercises.map((entry) => {
        const done = entry.sets.filter((s) => s.completed_at != null).length;
        const here = entry.id === current;
        return (
          <Pressable
            key={entry.id}
            accessibilityRole="button"
            accessibilityState={{ selected: here }}
            accessibilityLabel={`${entry.exercise.name}, ${done} of ${entry.sets.length} ${entry.sets.length === 1 ? 'set' : 'sets'}`}
            onPress={() => onChoose(entry)}
            style={({ pressed }) => [
              styles.row,
              { borderBottomColor: paper.line, borderBottomWidth: StyleSheet.hairlineWidth * 2, opacity: pressed ? 0.5 : 1 },
            ]}>
            <Text
              maxFontSizeMultiplier={MAX_TEXT_SCALE}
              numberOfLines={1}
              style={[styles.exercise, { color: here ? paper.ink : paper.dim }]}>
              {entry.exercise.name}
            </Text>
            {done === entry.sets.length && done > 0 ? (
              <Icon ios="checkmark" android="check" size={18} weight="semibold" color={paper.dim} />
            ) : (
              <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.count, { color: paper.dim }]}>
                {done} of {entry.sets.length}
              </Text>
            )}
          </Pressable>
        );
      })}
      {onAdd && <AddRow title="Add Exercise" onPress={onAdd} />}
    </OneSheet>
  );
}


const styles = StyleSheet.create({
  list: { marginTop: -8 },
  footer: { paddingHorizontal: 20, paddingTop: 8 },
  done: { height: 56, borderRadius: 28, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  doneTitle: { fontSize: 19, fontWeight: '700' },
  row: { minHeight: 54, flexDirection: 'row', alignItems: 'center' },
  set: { flex: 1, minHeight: 54, flexDirection: 'row', alignItems: 'center' },
  label: { width: 32, fontSize: 17, fontWeight: '500', fontVariant: ['tabular-nums'] },
  values: { flex: 1, fontSize: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
  side: { width: 44, height: 44, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  fixes: { flexDirection: 'row', gap: 10, paddingBottom: 12 },
  fix: { flex: 1, height: 50, borderRadius: 25, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center' },
  fixButton: { width: 48, height: 50, alignItems: 'center', justifyContent: 'center' },
  fixText: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  add: { gap: 10 },
  addTitle: { fontSize: 17, fontWeight: '600' },
  exercise: { flex: 1, fontSize: 20, fontWeight: '600' },
  count: { fontSize: 17, fontVariant: ['tabular-nums'] },
});
