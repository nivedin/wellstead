import { useEffect, useRef, type ComponentRef, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { SwipeToDelete } from '@/components/swipe-to-delete';
import { useColors } from '@/constants/theme';
import type { Exercise, SetValues, Unit, WorkoutSet } from '@/db/types';
import { entryText, MAX_TEXT_SCALE, type FieldKind } from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';
import { filledFrom, typedText } from '@/lib/one/values';
import { useSeconds } from '@/lib/one/use-seconds';
import { spokenTime, spokenWeight, repsWord } from '@/lib/one/words';
import { formatSet, formatSetWithUnit, hasValues, tagTitles } from '@/lib/set-format';
import { ROW } from '@/lib/table/place';
import type { Typing } from '@/lib/table/words';
import { formatDuration } from '@/lib/units';

/** Something whose place on the page is asked for. */
export type Placed = Pick<ComponentRef<typeof View>, 'getBoundingClientRect'>;

/** Where on the page something that opens a menu is. */
export type Anchor = { top: number; bottom: number };

/** What a finger does in the table. Read when it's done, so a row isn't drawn again for a new one. */
export type Hands = {
  set: (setId: string, at: Anchor) => void;
  type: (setId: string, field: FieldKind) => void;
  previous: (setId: string) => void;
  check: (setId: string) => void;
  time: (setId: string) => void;
  remove: (setId: string) => void;
};

/** Tells the page where a row or an exercise is, for it to be brought into view. */
export type Place = (id: string, view: Placed | null) => void;

/** The set in hand, as its row shows it. */
export type InHand = {
  setId: string;
  typing: Typing | null;
  /** When the count of a set being timed started. */
  since: number | null;
};

/** Values follow the text size only so far: a row is as high as it is. */
const MOST = 1.18;

type Props = {
  set: WorkoutSet;
  label: string;
  name: string;
  exercise: Pick<Exercise, 'name' | 'kind' | 'equipment'>;
  /** It has a weight: see `setFields`. */
  weighed: boolean;
  unit: Unit;
  previous: WorkoutSet | undefined;
  /** It beats every earlier workout. */
  record: boolean;
  /** A finished workout's sets are all done, so they have no check. */
  live: boolean;
  /** Given when it's this set's turn. */
  inHand: InHand | null;
  hands: RefObject<Hands>;
  place: Place;
};

/** One set: its number, last time's, and what it is or will be, in light once it's done or in hand. */
export function SetRow({ set, label, name, exercise, weighed, unit, previous, record, live, inHand, hands, place }: Props) {
  const paper = usePaper();
  const c = useColors();
  const { kind } = exercise;
  const done = set.completed_at != null;
  const values: SetValues = filledFrom(set, previous);
  const color = done || inHand !== null ? paper.ink : paper.dim;
  const said = [name, set.tag !== 'normal' && !name.startsWith(tagTitles[set.tag]) && tagTitles[set.tag], record && 'PR', set.rpe != null && `RPE ${set.rpe}`]
    .filter(Boolean)
    .join(', ');
  const number = useRef<ComponentRef<typeof View>>(null);
  const cell = (field: FieldKind) => (
    <Value
      field={field}
      text={shown(field, values, unit, exercise, inHand?.typing ?? null)}
      spoken={spoken(field, values, unit)}
      color={color}
      since={field === 'time' ? (inHand?.since ?? null) : null}
      typing={inHand?.typing?.field === field ? inHand.typing : null}
      onPress={() => hands.current.type(set.id, field)}
    />
  );
  return (
    <Animated.View
      ref={(view: Placed | null) => place(set.id, view)}
      layout={LinearTransition.duration(200)}
      // Under the rows round it, which its light falls past.
      style={inHand && styles.under}>
      {inHand && (
        <Animated.View
          entering={fadeIn(400)}
          exiting={fadeOut(300)}
          pointerEvents="none"
          style={[styles.pool, { experimental_backgroundImage: `radial-gradient(215px 40px at 52% 50%, ${paper.pool}, transparent)` }]}
        />
      )}
      <SwipeToDelete bare onDelete={() => hands.current.remove(set.id)}>
        <View style={styles.row}>
          {inHand?.typing && <Field at={inHand.typing.field} />}
          <Pressable
            ref={number}
            accessibilityRole="button"
            accessibilityLabel={said}
            onPress={() => {
              const { top, bottom } = number.current!.getBoundingClientRect();
              hands.current.set(set.id, { top, bottom });
            }}
            style={({ pressed }) => [styles.number, { opacity: pressed ? 0.5 : 1 }]}>
            <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.label, { color }]}>
              {label}
            </Text>
            {set.rpe != null && (
              <Text allowFontScaling={false} style={[styles.rpe, { color: paper.dim }]}>
                @{set.rpe}
              </Text>
            )}
          </Pressable>
          <Pressable
            disabled={!previous || set.completed_at != null}
            accessibilityRole="button"
            accessibilityLabel={`Previous, ${previous ? formatSetWithUnit(previous, kind, unit) : 'none'}`}
            onPress={() => hands.current.previous(set.id)}
            style={({ pressed }) => [styles.previous, { opacity: pressed ? 0.5 : 1 }]}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              maxFontSizeMultiplier={MAX_TEXT_SCALE}
              style={[styles.was, { color: inHand ? paper.dim : paper.faint }]}>
              {previous ? formatSet(previous, kind, unit) : '–'}
            </Text>
          </Pressable>
          {kind === 'duration' ? (
            cell('time')
          ) : (
            <>
              {weighed && cell('weight')}
              {cell('reps')}
            </>
          )}
          <View style={styles.end}>
            {record && (
              <Animated.Text
                entering={fadeIn(300).delay(250)}
                allowFontScaling={false}
                style={[styles.record, { color: c.onAccent, backgroundColor: c.accentFill }]}>
                PR
              </Animated.Text>
            )}
            {live && kind === 'duration' && set.completed_at == null && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={inHand?.since != null ? 'Stop Stopwatch' : 'Start Stopwatch'}
                onPress={() => hands.current.time(set.id)}
                style={({ pressed }) => [styles.play, { opacity: pressed ? 0.5 : 1 }]}>
                <Icon
                  ios={inHand?.since != null ? 'stop.fill' : 'play.fill'}
                  android={inHand?.since != null ? 'stop' : 'play_arrow'}
                  filled
                  size={inHand?.since != null ? 15 : 17}
                  color={c.accent}
                />
              </Pressable>
            )}
            {live && (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: set.completed_at != null }}
                accessibilityLabel={hasValues(values, kind) ? `${name}, ${formatSetWithUnit(values, kind, unit)}` : name}
                onPress={() => hands.current.check(set.id)}
                style={({ pressed }) => [styles.check, { opacity: pressed ? 0.5 : 1 }]}>
                <Mark done={done} inHand={inHand !== null} />
              </Pressable>
            )}
          </View>
        </View>
      </SwipeToDelete>
    </Animated.View>
  );
}

/** What a cell shows: what's typed in it, or the set's own, or what it would log. */
function shown(field: FieldKind, values: SetValues, unit: Unit, exercise: Props['exercise'], typing: Typing | null): string {
  if (typing?.field === field) return entryText(field, typing.entry.text).replace('-', '−') || (field === 'time' ? '0:00' : '0');
  return typedText(field, values, unit, exercise).replace('-', '−') || '–';
}

function spoken(field: FieldKind, values: SetValues, unit: Unit): string {
  if (field === 'time') return `Time, ${values.seconds == null ? 'none' : spokenTime(values.seconds)}`;
  if (field === 'weight') return `Weight, ${values.weight_kg == null ? 'none' : spokenWeight(values.weight_kg, unit)}`;
  return values.reps == null ? 'Reps, none' : `${values.reps} ${repsWord(values.reps)}`;
}

type ValueProps = {
  field: FieldKind;
  text: string;
  spoken: string;
  color: string;
  since: number | null;
  /** The keys are typing it. */
  typing: Typing | null;
  onPress: () => void;
};

/** A number. While it's typed it's picked out till the first figure takes its place, then has a caret where the next goes. */
function Value({ field, text, spoken, color, since, typing, onPress }: ValueProps) {
  const paper = usePaper();
  const c = useColors();
  const blank = typing?.entry.text === '';
  const picked = typing !== null && typing.entry.fresh && !blank;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ selected: typing !== null }}
      onPress={onPress}
      style={({ pressed }) => [styles.value, styles[field], { opacity: pressed ? 0.5 : 1 }]}>
      <View>
        {picked && <View style={[styles.picked, { backgroundColor: `${c.accent}6B` }]} />}
        <Text numberOfLines={1} maxFontSizeMultiplier={MOST} style={[styles.figure, { color: blank ? paper.faint : color }]}>
          {since === null ? text : <Counting since={since} />}
        </Text>
        {/* A time fills from the right, so its next figure always goes there. */}
        {typing && !picked && <Caret key={typing.entry.text} before={blank && field !== 'time'} />}
      </View>
    </Pressable>
  );
}

/** Round the number the keys are typing. It goes along from one of the set's to the next. */
function Field({ at }: { at: FieldKind }) {
  const c = useColors();
  const paper = usePaper();
  return (
    <Animated.View
      entering={fadeIn(120)}
      exiting={fadeOut(120)}
      layout={LinearTransition.duration(180).easing(easing)}
      style={[styles.field, fields[at], { backgroundColor: paper.quiet, borderColor: c.accent }]}
    />
  );
}

/** Where the next figure goes: lit again with every one typed. */
function Caret({ before }: { before: boolean }) {
  const c = useColors();
  const still = useReducedMotion();
  const lit = useSharedValue(1);
  useEffect(() => {
    if (still) return;
    const at = (value: number, after: number) => withDelay(after, withTiming(value, { duration: 0 }));
    lit.set(withRepeat(withSequence(at(0, 583), at(1, 477)), -1));
  }, [still, lit]);
  const style = useAnimatedStyle(() => ({ opacity: lit.get() }));
  return <Animated.View style={[styles.caret, before ? styles.before : styles.after, { backgroundColor: c.accent }, style]} />;
}

const Counting = ({ since }: { since: number }) => formatDuration(useSeconds(since));

/** How large a value is. */
const VALUE = 22;
const TICK = 22;
const easing = Easing.bezier(0.23, 1, 0.32, 1);
/** Opens from left to right, as a tick is drawn: what's in it moves the other way and so stays where it is. */
const opens = (from: number) => () => {
  'worklet';
  return {
    initialValues: { transform: [{ translateX: from }] },
    animations: { transform: [{ translateX: withTiming(0, { duration: 300, easing }) }] },
  };
};

/** The ring to tap, and the tick in its place once the set's logged. */
function Mark({ done, inHand }: { done: boolean; inHand: boolean }) {
  const paper = usePaper();
  const still = useReducedMotion();
  if (!done) {
    return (
      <Animated.View
        key="ring"
        entering={fadeIn(160)}
        exiting={fadeOut(160)}
        style={[styles.ring, inHand ? { borderWidth: 2.25, borderColor: paper.ink } : { borderColor: paper.faint }]}
      />
    );
  }
  return (
    <Animated.View key="tick" entering={still ? fadeIn(160) : opens(-TICK)} exiting={fadeOut(120)} style={styles.tick}>
      <Animated.View entering={still ? undefined : opens(TICK)}>
        <Icon ios="checkmark" android="check" size={TICK - 3} weight="bold" color={paper.ink} />
      </Animated.View>
    </Animated.View>
  );
}

/** The columns after last time's numbers, from the right. */
const END = 86;
const REPS = 58;
const WEIGHT = 92;
const TIME = 150;

/** The field in each of them. */
const fields = {
  reps: { right: END + 3, width: REPS - 6 },
  weight: { right: END + REPS + 3, width: WEIGHT - 6 },
  time: { right: END + (TIME - WEIGHT) / 2, width: WEIGHT },
};

const styles = StyleSheet.create({
  under: { zIndex: -1 },
  pool: { position: 'absolute', left: 0, right: 0, top: -20, bottom: -20 },
  row: { height: ROW, flexDirection: 'row', alignItems: 'center' },
  number: { width: 62, height: ROW, paddingLeft: 20, justifyContent: 'center' },
  label: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2, fontVariant: ['tabular-nums'] },
  rpe: { fontSize: 11, lineHeight: 13, fontWeight: '500', marginTop: -2, marginBottom: -1, fontVariant: ['tabular-nums'] },
  previous: { flex: 1, height: ROW, justifyContent: 'center' },
  was: { fontSize: 16, letterSpacing: -0.16, fontVariant: ['tabular-nums'] },
  value: { height: ROW, alignItems: 'center', justifyContent: 'center' },
  weight: { width: WEIGHT },
  reps: { width: REPS },
  time: { width: TIME },
  figure: { fontSize: VALUE, fontWeight: '700', letterSpacing: -0.03 * VALUE, fontVariant: ['tabular-nums'] },
  field: { position: 'absolute', top: (ROW - 34) / 2, height: 34, borderWidth: 1.75, borderRadius: 10, borderCurve: 'continuous' },
  picked: { position: 'absolute', left: -4, right: -4, top: 0, bottom: 0, borderRadius: 5, borderCurve: 'continuous' },
  caret: { position: 'absolute', top: 2, bottom: 2, width: 2.5, borderRadius: 1.25 },
  // Never `left: '100%'`: that's measured in the column, and lands in the next one.
  after: { right: -3.5 },
  before: { left: -3.5 },
  end: { width: END, height: ROW, paddingRight: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  record: {
    position: 'absolute',
    right: 53,
    fontSize: 11,
    lineHeight: 17,
    fontWeight: '800',
    letterSpacing: 0.3,
    paddingHorizontal: 5,
    borderRadius: 5,
    overflow: 'hidden',
  },
  play: { width: 34, height: ROW, alignItems: 'center', justifyContent: 'center' },
  check: { width: 48, height: ROW, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 25, height: 25, borderRadius: 12.5, borderWidth: 1.75 },
  tick: { width: TICK, height: TICK, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
