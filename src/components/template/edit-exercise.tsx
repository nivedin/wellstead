import * as Haptics from 'expo-haptics';
import { useRef, type ComponentRef, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { Quiet } from '@/components/page/parts';
import { ReorderHandle } from '@/components/reorder';
import { SwipeToDelete } from '@/components/swipe-to-delete';
import type { Placed } from '@/components/table/row';
import { Field, shown, spoken, Value } from '@/components/table/value';
import type { From } from '@/components/tabs/menu';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { PrintView } from '@/components/tabs/print';
import { useColors } from '@/constants/theme';
import type { Exercise, Unit } from '@/db/types';
import { MAX_TEXT_SCALE, type FieldKind } from '@/lib/keypad';
import { inBrackets, withoutEquipment } from '@/lib/labels';
import { fadeIn, fadeOut } from '@/lib/motion';
import { setName } from '@/lib/one/words';
import { isAssisted, setFields, setLabels, tagTitles } from '@/lib/set-format';
import { ROW } from '@/lib/table/place';
import type { DraftExercise } from '@/lib/template-draft';

import type { Edit } from './use-typing';

/** What a finger does with an exercise of the template. Read when it's done, so one isn't drawn again for a new one. */
export type EditHands = {
  menu: (id: string, from: From) => void;
  setMenu: (setId: string, from: From) => void;
  type: (setId: string, field: FieldKind) => void;
  removeSet: (setId: string) => void;
  addSet: (id: string) => void;
};

type Props = {
  entry: DraftExercise;
  exercise: Exercise;
  index: number;
  unit: Unit;
  supersetLabel?: string;
  /** Given while a number of its is typed. */
  edit: Edit | null;
  hands: RefObject<EditHands>;
  place: (setId: string, view: Placed | null) => void;
};

const slide = LinearTransition.duration(200);

/** An exercise as it's planned: who does it, and its sets under one another. */
export function EditExercise({ entry, exercise, index, unit, supersetLabel, edit, hands, place }: Props) {
  const c = useColors();
  const paper = usePaper();
  const more = useRef<ComponentRef<typeof View>>(null);
  const { kind } = exercise;
  const { sets } = entry;
  const labels = setLabels(sets);
  // A weight on the body that's typed down to none still has its column till the keys leave it.
  const weighed = edit?.field === 'weight' || setFields(exercise, sets).includes('weight');
  const fields: FieldKind[] = kind === 'duration' ? ['time'] : weighed ? ['weight', 'reps'] : ['reps'];
  const heads = {
    time: 'Time',
    reps: 'Reps',
    weight: (isAssisted(exercise) ? '−' : kind === 'bodyweight_reps' ? '+' : '') + unit,
  };
  const equipment = inBrackets(exercise.name);
  const open = () => hands.current.menu(entry.id, more);
  return (
    <Animated.View
      // Comes in once what's below has slid out of its way.
      entering={fadeIn(220).delay(180)}
      exiting={fadeOut(160)}
      layout={LinearTransition.duration(220)}
      style={styles.exercise}>
      <View pointerEvents="none" style={styles.lifter}>
        <PrintView print={{ of: 'lifter', name: exercise.name, muscle: exercise.muscle }} width={LIFTER} />
        {/* They go into the page over the headings. */}
        <View
          style={[styles.fall, { experimental_backgroundImage: `linear-gradient(${paper.page}00, ${paper.page} 58%)` }]}
        />
      </View>
      <ReorderHandle index={index} style={styles.title}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={[supersetLabel, exercise.name].filter(Boolean).join(', ')}
          onPress={open}
          style={({ pressed }) => pressed && styles.pressed}>
          <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.name, { color: paper.ink }]}>
            {supersetLabel && <Text style={{ color: c.accent }}>{`${supersetLabel}\u00A0\u00A0`}</Text>}
            {withoutEquipment(exercise.name)}
            {equipment && <Quiet>{`  ${equipment}`}</Quiet>}
          </Text>
        </Pressable>
      </ReorderHandle>
      <Pressable
        ref={more}
        accessibilityRole="button"
        accessibilityLabel={`${exercise.name}, Options`}
        onPress={open}
        style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
        <Icon ios="ellipsis" android="more_horiz" size={21} weight="semibold" color={paper.dim} />
      </Pressable>

      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.heads}>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[words.small, styles.setHead, { color: paper.dim }]}>
          Set
        </Text>
        {fields.map((field) => (
          <Text
            key={field}
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={[words.small, styles.head, styles[field], { color: paper.dim }]}>
            {heads[field]}
          </Text>
        ))}
      </View>
      {sets.map((set, i) => {
        const mine = edit?.setId === set.id ? edit : null;
        const said = setName(sets, set);
        return (
          <View key={set.id} ref={(view: Placed | null) => place(set.id, view)}>
            <SwipeToDelete bare onDelete={() => hands.current.removeSet(set.id)}>
              <View style={styles.row}>
                {mine && <Field at={COLUMNS[mine.field]} />}
                <SetNumber
                  label={labels[i]}
                  said={
                    set.tag === 'normal' || said.startsWith(tagTitles[set.tag])
                      ? said
                      : `${said}, ${tagTitles[set.tag]}`
                  }
                  onPress={(from) => hands.current.setMenu(set.id, from)}
                />
                {fields.map((field) => (
                  <Value
                    key={field}
                    field={field}
                    text={shown(field, set, unit, exercise, mine)}
                    spoken={spoken(field, set, unit)}
                    color={paper.ink}
                    typing={mine?.field === field ? mine : null}
                    onPress={() => hands.current.type(set.id, field)}
                    style={styles[field]}
                  />
                ))}
              </View>
            </SwipeToDelete>
          </View>
        );
      })}
      <Animated.View layout={slide}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            Haptics.selectionAsync();
            hands.current.addSet(entry.id);
          }}
          style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
          <Icon ios="plus" android="add" size={19} weight="medium" color={paper.dim} />
          <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.text, { color: paper.dim }]}>
            Add Set
          </Text>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

/** Which set it is, which opens what kind it is. */
function SetNumber({ label, said, onPress }: { label: string; said: string; onPress: (from: From) => void }) {
  const paper = usePaper();
  const own = useRef<ComponentRef<typeof View>>(null);
  return (
    <Pressable
      ref={own}
      accessibilityRole="button"
      accessibilityLabel={said}
      onPress={() => onPress(own)}
      style={({ pressed }) => [styles.number, pressed && styles.pressed]}>
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.text, words.strong, { color: paper.dim }]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Who does it, small, at the right. */
const LIFTER = 118;
/** The columns, from the page's right margin, and the field round a number in each. */
const [REPS, WEIGHT, TIME] = [64, 90, 88];
const COLUMNS = {
  reps: { right: EDGE + 3, width: REPS - 6 },
  weight: { right: EDGE + REPS + 3, width: WEIGHT - 6 },
  time: { right: EDGE - 6, width: TIME - 12 },
};

const styles = StyleSheet.create({
  exercise: { paddingBottom: 44 },
  lifter: { position: 'absolute', right: 46, top: -14 },
  fall: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 54 },
  title: { minHeight: 44, paddingLeft: EDGE, marginRight: 154 },
  name: { fontSize: 22, lineHeight: 27, fontWeight: '700', letterSpacing: -0.62 },
  more: {
    position: 'absolute',
    right: 8,
    top: -9,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.55 },
  heads: { marginTop: 9, height: 26, paddingRight: EDGE, flexDirection: 'row', alignItems: 'center' },
  setHead: { flex: 1, paddingLeft: EDGE },
  head: { textAlign: 'center' },
  row: { height: ROW, paddingRight: EDGE, flexDirection: 'row', alignItems: 'center' },
  number: { flex: 1, height: ROW, paddingLeft: EDGE, justifyContent: 'center' },
  reps: { width: REPS },
  weight: { width: WEIGHT },
  // In line with the reps of the others.
  time: { width: TIME, marginRight: (REPS - TIME) / 2 },
  add: { height: ROW, paddingHorizontal: EDGE, flexDirection: 'row', alignItems: 'center', gap: 13 },
});
