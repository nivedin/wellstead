import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withTiming } from 'react-native-reanimated';

import { GO, GoButton, StepButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { usePage } from '@/components/page/page';
import { UndoOver } from '@/components/page/parts';
import { Plates, stepWords } from '@/components/table/dock';
import { TypingKeys } from '@/components/table/keys';
import { EDGE, RoundButton } from '@/components/tabs/parts';
import { fadeIn, fadeOut, riseIn } from '@/lib/motion';
import { isOlympic } from '@/lib/plates';
import { OLYMPIC_BAR } from '@/lib/progression';
import { LINE } from '@/lib/table/place';
import { useLeft } from '@/lib/table/use-left';
import { platesText } from '@/lib/table/words';
import { toDisplayWeight } from '@/lib/units';

import type { TypingState } from './use-typing';

/** What a round button beside the main one takes of its width. */
const BESIDE = GO + 12;
/** Under the keys, and what they fade into the page over. */
const UNDER = 10;
const FADE = 40;

type FootProps = {
  typing: TypingState;
  /** There's no exercise yet. */
  empty: boolean;
  /** It has a name to be saved under. */
  named: boolean;
  onAdd: () => void;
  onSave: () => void;
};

/** What saves it, and what adds to it; or while a number is typed, what changes that and what puts the keys away. */
export function EditFoot({ typing, empty, named, onAdd, onSave }: FootProps) {
  const { edit, by, unit, does } = typing;
  const left = !empty;
  const right = edit !== null;
  const inset = useAnimatedStyle(() => ({
    left: withTiming(left ? BESIDE : 0, { duration: 300 }),
    right: withTiming(right ? BESIDE : 0, { duration: 300 }),
  }));
  return (
    <View pointerEvents="box-none" style={styles.dock}>
      <Animated.View style={[styles.main, inset]}>
        {edit ? (
          <GoButton kind="done" title="Done" onPress={does.finish} />
        ) : empty ? (
          <GoButton kind="add" title="Add Exercises" onPress={onAdd} />
        ) : (
          <GoButton kind="save" title="Save" disabled={!named} onPress={onSave} />
        )}
      </Animated.View>
      {!edit && !empty && (
        <Animated.View key="add" entering={fadeIn(200)} exiting={fadeOut(120)} style={styles.left}>
          <RoundButton icon={{ ios: 'plus', android: 'add' }} label="Add Exercises" onPress={onAdd} />
        </Animated.View>
      )}
      {edit && (
        <Animated.View key="less" entering={fadeIn(200)} exiting={fadeOut(120)} style={styles.left}>
          <StepButton {...stepWords(edit.field, by, unit, -1)} onStep={() => does.step(-1)} />
        </Animated.View>
      )}
      {edit && (
        <Animated.View key="more" entering={fadeIn(200)} exiting={fadeOut(120)} style={styles.right}>
          <StepButton {...stepWords(edit.field, by, unit, 1)} onStep={() => does.step(1)} />
        </Animated.View>
      )}
    </View>
  );
}

/** How high a row of keys is on a page this tall: a short one's give way for the sets to show. */
const rowOf = (tall: number) => Math.round(Math.min(52, Math.max(44, tall / 16)));
/** How much of the page the keys take, from the button up. */
export const keysHigh = (tall: number) => LINE + 4 + 4 * rowOf(tall) + UNDER;

/** The keys over the button at the foot, and what can be put back over all of it. */
export function EditKeys({ typing }: { typing: TypingState }) {
  const { edit } = typing;
  const { tall } = usePage();
  return (
    <>
      {edit && <Typed typing={typing} />}
      <UndoOver more={edit ? keysHigh(tall) : 0} />
    </>
  );
}

function Typed({ typing: { edit, exercise, unit, set, onto, does } }: { typing: TypingState }) {
  const paper = usePaper();
  const still = useReducedMotion();
  const { rests, tall } = usePage();
  const weight = toDisplayWeight(Math.abs(set?.weight_kg ?? 0), unit);
  // The plates wait for a pause in the typing, and it's never less than the bar.
  const load = useLeft(weight, edit?.field === 'weight', exercise && isOlympic(exercise) ? OLYMPIC_BAR[unit] : 0);
  const plates =
    edit?.field === 'weight' && exercise && set?.weight_kg != null ? platesText(exercise, load, unit) : null;
  if (!edit) return null;
  return (
    <Animated.View
      entering={riseIn(40, still).duration(340)}
      exiting={fadeOut(150)}
      style={[styles.keys, { bottom: rests + GO, height: keysHigh(tall) }]}>
      <View pointerEvents="none" style={styles.back}>
        <View
          style={{ height: FADE, experimental_backgroundImage: `linear-gradient(${paper.page}00, ${paper.page})` }}
        />
        <View style={[styles.fill, { backgroundColor: paper.page }]} />
      </View>
      <TypingKeys
        kind={edit.field}
        row={rowOf(tall)}
        next={onto && (onto === 'set' ? 'Next Set' : 'Next')}
        onKey={does.press}
        onNext={does.next}
        onHide={does.finish}>
        {plates !== null && (
          <Animated.View entering={fadeIn(180)} exiting={fadeOut(90)}>
            <Plates text={plates} />
          </Animated.View>
        )}
      </TypingKeys>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  dock: { height: GO },
  main: { position: 'absolute', top: 0 },
  left: { position: 'absolute', left: 0, top: 0 },
  right: { position: 'absolute', right: 0, top: 0 },
  keys: { position: 'absolute', left: 0, right: 0, paddingHorizontal: EDGE },
  back: { position: 'absolute', left: 0, right: 0, top: -FADE, bottom: 0 },
});
