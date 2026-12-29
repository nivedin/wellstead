import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withTiming, type SharedValue } from 'react-native-reanimated';

import { Glides } from '@/components/glide/glide';
import { GO, GoButton, StepButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { Undo } from '@/components/undo';
import { useColors } from '@/constants/theme';
import type { Unit } from '@/db/types';
import { MAX_TEXT_SCALE, type FieldKind } from '@/lib/keypad';
import { withoutEquipment } from '@/lib/labels';
import { fadeIn, fadeOut, riseIn } from '@/lib/motion';
import { useSeconds } from '@/lib/one/use-seconds';
import { setName, setTitle, spokenTime } from '@/lib/one/words';
import { formatToDoWithUnit, hasValues } from '@/lib/set-format';
import { BESIDE, LINE, type Frame } from '@/lib/table/place';
import { formatDuration } from '@/lib/units';

import { Clock } from './clock';
import { TypingKeys } from './keys';
import { REST_STEP, type Corner, type Table } from './use-table';

/** The page's margin. */
const SIDE = 20;

type DockProps = {
  frame: Frame;
  table: Table;
  /** The set in hand is out of sight: the button says what it would log, on its own. */
  elsewhere: boolean;
  gone: SharedValue<number>;
  /** There's nothing here to press: a finished workout is only read, or a note is being written. */
  away: boolean;
};

/** The main button with − and + on each side of it, and over it a clock, a line of words, or the keys. */
export function Dock({ frame, table, elsewhere, gone, away }: DockProps) {
  const { mode, typing, corner, rest, hold, does } = table;
  const still = useReducedMotion();
  const shown = useAnimatedStyle(() => ({ opacity: 1 - gone.get() }));
  const beside = mode === 'rest' || mode === 'type' || (!elsewhere && (mode === 'log' || mode === 'ready'));
  const inset = useAnimatedStyle(() => {
    const by = withTiming(beside ? BESIDE : 0, { duration: 300 });
    return { left: by, right: by };
  });
  const line = typing ? null : corner;
  return (
    <Animated.View
      pointerEvents={away ? 'none' : 'box-none'}
      style={[StyleSheet.absoluteFill, shown]}>
      {typing && (
        <Animated.View
          entering={riseIn(40, still).duration(340)}
          exiting={fadeOut(150)}
          style={[styles.keys, { top: frame.go - frame.pad - LINE, height: frame.pad + LINE }]}>
          <TypingKeys
            kind={typing.field}
            row={frame.key}
            next={table.onto && (table.onto === 'set' ? 'Next Set' : 'Next')}
            onKey={does.press}
            onNext={does.next}
            onHide={does.finish}>
            {rest && <RestLeft {...rest} />}
            <Line corner={corner} tight={rest !== null} />
          </TypingKeys>
        </Animated.View>
      )}
      {!typing && (rest || hold) && (
        <View pointerEvents="none" style={[styles.clock, { bottom: frame.height - frame.go + (line ? LINE - 3 : 20) }]}>
          <Clock key={mode} rest={rest} hold={hold} width={frame.width - 2 * SIDE} />
        </View>
      )}
      <View pointerEvents="box-none" style={[styles.line, { top: frame.go - LINE }]}>
        <Line corner={line} />
      </View>
      <View pointerEvents="box-none" style={[styles.dock, { top: frame.go }]}>
        <Animated.View style={[styles.main, inset]}>
          <Glides as="go">{mainOf(table, elsewhere)}</Glides>
        </Animated.View>
        {beside && (
          <Animated.View key="less" entering={fadeIn(200)} exiting={fadeOut(120)} style={styles.less}>
            <StepButton {...stepFor(table, -1)} onStep={() => does.step(-1)} />
          </Animated.View>
        )}
        {beside && (
          <Animated.View key="more" entering={fadeIn(200)} exiting={fadeOut(120)} style={styles.more}>
            <Glides as="round">
              <StepButton {...stepFor(table, 1)} onStep={() => does.step(1)} />
            </Glides>
          </Animated.View>
        )}
      </View>
    </Animated.View>
  );
}

/** What's left of a rest while the next set's numbers are typed. */
function RestLeft({ endsAt, total }: NonNullable<Table['rest']>) {
  const c = useColors();
  const left = Math.min(total, useSeconds(endsAt, true));
  return (
    <Text
      accessibilityRole="timer"
      accessibilityLabel={`Rest, ${spokenTime(left)} left`}
      maxFontSizeMultiplier={MAX_TEXT_SCALE}
      style={[styles.words, styles.strong, { color: c.accent }]}>
      {formatDuration(left)}
    </Text>
  );
}

const stepFor = ({ mode, chosen, by, unit }: Table, way: 1 | -1) =>
  mode === 'rest' ? stepWords('rest', REST_STEP, unit, way) : stepWords(chosen, by, unit, way);

/** What a round button says: by how much, and of what. */
export function stepWords(chosen: FieldKind | 'rest', by: number, unit: Unit, way: 1 | -1) {
  const title = `${way < 0 ? '−' : '+'}${by}`;
  if (chosen === 'rest' || chosen === 'time') {
    return { title, of: chosen === 'rest' ? undefined : 'sec', label: `${by} seconds ${way < 0 ? 'less' : 'more'}` };
  }
  if (chosen === 'weight') return { title, of: unit, label: way < 0 ? 'Less weight' : 'More weight' };
  return { title, of: 'rep', label: way < 0 ? 'One rep less' : 'One rep more' };
}

/** The one main button, which says what it does; and with the set out of sight, what it would log. */
function mainOf(table: Table, elsewhere: boolean) {
  const { mode, hand, values, unit, does } = table;
  if (mode === 'rest') return <GoButton title="Skip Rest" kind="rest" hushed onPress={does.go} />;
  const plain = mode === 'empty' ? 'Add Exercises' : mode === 'end' ? 'Finish Workout' : mode === 'hold' ? 'Stop and Log' : null;
  if (plain || !hand) return <GoButton title={plain ?? 'Done'} kind={plain ?? 'done'} onPress={does.go} />;
  if (table.only) return <GoButton title="Done" kind="done" onPress={does.go} />;
  const { exercise, sets } = hand.entry;
  const word = exercise.kind === 'duration' ? 'Start' : 'Log';
  if (!elsewhere || mode === 'type') {
    return <GoButton title={`${word} ${setTitle(sets, hand.set)}`} kind={`${word}:${hand.set.id}`} onPress={does.go} />;
  }
  return (
    <GoButton
      title={`${word} ${setName(sets, hand.set)}`}
      detail={hasValues(values, exercise.kind) ? formatToDoWithUnit(values, exercise.kind, unit) : undefined}
      above={withoutEquipment(exercise.name)}
      kind={`elsewhere:${hand.set.id}`}
      onPress={does.go}
    />
  );
}

/** So many characters of plates have no room for the words after them, beside a rest's time. */
const LONG = 14;

/** What to try, what goes on each side of the bar, or the time to hold for. It's `tight` beside a rest's time. */
function Line({ corner, tight = false }: { corner: Corner | null; tight?: boolean }) {
  const c = useColors();
  const paper = usePaper();
  if (!corner) return null;
  const text = [styles.words, { color: paper.dim }];
  return (
    <Animated.View key={corner.kind} entering={fadeIn(180).delay(90)} exiting={fadeOut(90)} pointerEvents="box-none" style={styles.said}>
      {corner.kind === 'try' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${corner.text}, ${corner.why}`}
          onPress={corner.take}
          hitSlop={{ left: 12, right: 12 }}
          style={({ pressed }) => [styles.try, { opacity: pressed ? 0.5 : 1 }]}>
          <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={text}>
            <Text style={[styles.strong, { color: c.accent }]}>{corner.text}</Text>
            {`  ${corner.why}`}
          </Text>
        </Pressable>
      ) : corner.kind === 'plates' ? (
        <Plates text={corner.text} tight={tight} />
      ) : (
        <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={text}>
          Goal <Text style={[styles.plates, { color: paper.ink }]}>{corner.text}</Text>
        </Text>
      )}
    </Animated.View>
  );
}

/** What goes on each side of the bar: see `platesText`. */
export function Plates({ text, tight = false }: { text: string; tight?: boolean }) {
  const paper = usePaper();
  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.75}
      maxFontSizeMultiplier={MAX_TEXT_SCALE}
      accessibilityLabel={text === '' ? 'Empty bar' : `${text} each side`}
      style={[styles.words, { color: paper.dim }]}>
      <Text style={[styles.plates, { color: paper.ink }]}>{text || 'Empty bar'}</Text>
      {text !== '' && !(tight && text.length > LONG) && '  each side'}
    </Text>
  );
}

type UndoProps = { frame: Frame; covered: SharedValue<number>; gone: SharedValue<number> };

/** Puts back what's just been taken away, for a few seconds, over all that's at the foot. */
export function UndoButton({ frame, covered, gone }: UndoProps) {
  const place = useAnimatedStyle(() => ({ transform: [{ translateY: gone.get() * GO - covered.get() }] }));
  return (
    <Animated.View pointerEvents="box-none" style={[styles.undo, { top: frame.go - 12 - 44 }, place]}>
      <Undo />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', left: SIDE, right: SIDE, height: GO },
  main: { position: 'absolute', top: 0 },
  less: { position: 'absolute', left: 0, top: 0 },
  more: { position: 'absolute', right: 0, top: 0 },
  clock: { position: 'absolute', left: SIDE, right: SIDE },
  line: { position: 'absolute', left: SIDE, right: SIDE, height: LINE, alignItems: 'center' },
  keys: { position: 'absolute', left: 0, right: 0, paddingHorizontal: SIDE },
  said: { height: LINE, flexShrink: 1, justifyContent: 'center' },
  try: { height: LINE, justifyContent: 'center' },
  words: { fontSize: 16, letterSpacing: -0.16, fontVariant: ['tabular-nums'] },
  strong: { fontWeight: '700' },
  plates: { fontWeight: '600' },
  undo: { position: 'absolute', left: SIDE, right: SIDE, height: 44, alignItems: 'flex-end' },
});
