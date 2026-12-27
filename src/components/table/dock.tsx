import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withTiming, type SharedValue } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { GO, GoButton, StepButton } from '@/components/one/controls';
import { Keys } from '@/components/one/pad';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { withoutEquipment } from '@/lib/labels';
import { fadeIn, fadeOut, riseIn } from '@/lib/motion';
import { useSeconds } from '@/lib/one/use-seconds';
import { setName, setTitle, spokenTime } from '@/lib/one/words';
import { formatSetWithUnit, hasValues } from '@/lib/set-format';
import { LINE, type Frame } from '@/lib/table/place';
import { useUndo } from '@/lib/undo';
import { formatDuration } from '@/lib/units';

import { Clock } from './clock';
import { REST_STEP, type Corner, type Table } from './use-table';

/** What − and + on each side of the main button take of its width. */
const BESIDE = 76;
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
  const edge = [styles.edge, table.onto === 'set' && styles.wide];
  return (
    <Animated.View
      pointerEvents={away ? 'none' : 'box-none'}
      style={[StyleSheet.absoluteFill, shown]}>
      {typing && (
        <Animated.View
          entering={riseIn(40, still).duration(340)}
          exiting={fadeOut(150)}
          style={[styles.keys, { top: frame.go - frame.pad - LINE, height: frame.pad + LINE }]}>
          <View style={styles.over}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hide Keypad"
              onPress={() => {
                Haptics.selectionAsync();
                does.finish();
              }}
              style={({ pressed }) => [edge, { opacity: pressed ? 0.5 : 1 }]}>
              <Hide />
            </Pressable>
            <View style={styles.between}>
              {rest && <RestLeft {...rest} />}
              <Line corner={corner} tight={rest !== null} />
            </View>
            {/* On to the set's next number, or to another set, which it says. After the last there's nowhere to go. */}
            <View style={edge}>{table.onto && <Next title={table.onto === 'set' ? 'Next Set' : 'Next'} onPress={does.next} />}</View>
          </View>
          <Keys kind={typing.field} row={frame.key} onKey={does.press} />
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
          <Main table={table} elsewhere={elsewhere} />
        </Animated.View>
        {beside && (
          <Animated.View key="less" entering={fadeIn(200)} exiting={fadeOut(120)} style={styles.less}>
            <StepButton {...stepFor(table, -1)} onStep={() => does.step(-1)} />
          </Animated.View>
        )}
        {beside && (
          <Animated.View key="more" entering={fadeIn(200)} exiting={fadeOut(120)} style={styles.more}>
            <StepButton {...stepFor(table, 1)} onStep={() => does.step(1)} />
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

function Hide() {
  const paper = usePaper();
  return <Icon ios="keyboard.chevron.compact.down" android="keyboard_hide" size={23} color={paper.dim} />;
}

function Next({ title, onPress }: { title: string; onPress: () => void }) {
  const paper = usePaper();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.next, { opacity: pressed ? 0.5 : 1 }]}>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={[styles.nextText, { color: paper.ink }]}>
        {title}
      </Text>
    </Pressable>
  );
}

/** What a round button says: by how much, and of what. */
function stepFor({ mode, chosen, by, unit }: Table, way: 1 | -1) {
  const resting = mode === 'rest';
  const much = resting ? REST_STEP : by;
  const title = `${way < 0 ? '−' : '+'}${much}`;
  if (resting || chosen === 'time') return { title, of: resting ? undefined : 'sec', label: `${much} seconds ${way < 0 ? 'less' : 'more'}` };
  if (chosen === 'weight') return { title, of: unit, label: way < 0 ? 'Less weight' : 'More weight' };
  return { title, of: 'rep', label: way < 0 ? 'One rep less' : 'One rep more' };
}

/** The one main button, which says what it does; and with the set out of sight, what it would log. */
function Main({ table, elsewhere }: Pick<DockProps, 'table' | 'elsewhere'>) {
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
      detail={hasValues(values, exercise.kind) ? formatSetWithUnit(values, exercise.kind, unit) : undefined}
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
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          accessibilityLabel={corner.text === '' ? 'Empty bar' : `${corner.text} each side`}
          style={text}>
          <Text style={[styles.plates, { color: paper.ink }]}>{corner.text || 'Empty bar'}</Text>
          {corner.text !== '' && !(tight && corner.text.length > LONG) && '  each side'}
        </Text>
      ) : (
        <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={text}>
          Goal <Text style={[styles.plates, { color: paper.ink }]}>{corner.text}</Text>
        </Text>
      )}
    </Animated.View>
  );
}

type UndoProps = { frame: Frame; covered: SharedValue<number>; gone: SharedValue<number> };

/** Puts back what's just been taken away, for a few seconds, over all that's at the foot. */
export function UndoButton({ frame, covered, gone }: UndoProps) {
  const paper = usePaper();
  const still = useReducedMotion();
  const offer = useUndo();
  const place = useAnimatedStyle(() => ({ transform: [{ translateY: gone.get() * GO - covered.get() }] }));
  return (
    <Animated.View pointerEvents="box-none" style={[styles.undo, { top: frame.go - 12 - 44 }, place]}>
      {offer && (
        <Animated.View entering={riseIn(8, still).duration(220)} exiting={fadeOut(140)}>
          <PressScale
            accessibilityLabel={offer.label ? `${offer.label}, Undo` : 'Undo'}
            accessibilityLiveRegion="polite"
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              offer.undo();
            }}
            style={[styles.pill, { backgroundColor: paper.hush }]}>
            {offer.label && (
              <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.words, styles.what, { color: paper.dim }]}>
                {offer.label}
              </Text>
            )}
            <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.undoText, { color: paper.ink }]}>
              Undo
            </Text>
          </PressScale>
        </Animated.View>
      )}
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
  keys: { position: 'absolute', left: SIDE, right: SIDE },
  over: { height: LINE + 4, flexDirection: 'row' },
  edge: { width: 64, height: LINE, justifyContent: 'center' },
  wide: { width: 80 },
  between: { flex: 1, height: LINE, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  next: { height: LINE, alignItems: 'flex-end', justifyContent: 'center' },
  nextText: { fontSize: 17, fontWeight: '600', letterSpacing: -0.17 },
  said: { height: LINE, flexShrink: 1, justifyContent: 'center' },
  try: { height: LINE, justifyContent: 'center' },
  words: { fontSize: 16, letterSpacing: -0.16, fontVariant: ['tabular-nums'] },
  strong: { fontWeight: '700' },
  plates: { fontWeight: '600' },
  undo: { position: 'absolute', left: SIDE, right: SIDE, height: 44, alignItems: 'flex-end' },
  pill: {
    height: 44,
    paddingHorizontal: 20,
    borderRadius: 22,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  what: { flexShrink: 1 },
  undoText: { fontSize: 17, fontWeight: '600', letterSpacing: -0.17 },
});
