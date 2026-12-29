import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useRef, type ComponentRef, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { LinearTransition, useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { ExerciseTimeline, type TimelineFrame } from '@/components/exercise-timeline';
import { Glides } from '@/components/glide/glide';
import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { ReorderHandle } from '@/components/reorder';
import { restTitle } from '@/components/rest-dial';
import { SavedInput } from '@/components/saved-input';
import type { AccentId } from '@/constants/accents';
import { useColors } from '@/constants/theme';
import type { Unit, WorkoutSet } from '@/db/types';
import { matchPrevious, updateWorkoutExercise, type WorkoutDetail } from '@/db/workouts';
import type { ExerciseTime } from '@/lib/exercise-time';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { inBrackets, withoutEquipment } from '@/lib/labels';
import { fadeIn, fadeOut } from '@/lib/motion';
import { setName } from '@/lib/one/words';
import { recordSetId } from '@/lib/progress';
import { isAssisted, setFields, setLabels } from '@/lib/set-format';
import { HEADS, ROW } from '@/lib/table/place';
import { formatHoursMinutes } from '@/lib/units';

import { Lifter } from './lifter';
import { SetRow, type Anchor, type Hands, type InHand, type Place, type Placed } from './row';

type Entry = WorkoutDetail['exercises'][number];

type Props = {
  entry: Entry;
  /** Its sets, with what's being changed in one of them. */
  sets: WorkoutSet[];
  index: number;
  unit: Unit;
  accent: AccentId;
  supersetLabel?: string;
  /** How long it has taken so far and when, from its checked sets, and the workout that's drawn against. */
  time?: ExerciseTime;
  frame: TimelineFrame;
  previous: WorkoutSet[];
  earlierBest: number | null;
  /** How long to rest after its sets. */
  rest: number;
  live: boolean;
  /** It's this exercise's turn: the others' names stand back. */
  now: boolean;
  /** There's no telling whose turn it is: every set is done, or the workout is over. */
  all: boolean;
  inHand: InHand | null;
  /** How many of its sets have been logged since the page opened. */
  reps: number;
  noted: boolean;
  timed: boolean;
  hands: RefObject<Hands & Own>;
  place: Place;
};

/** What a finger does with an exercise itself. */
export type Own = {
  menu: (entryId: string, at: Anchor) => void;
  addSet: (entryId: string) => void;
  note: (entryId: string) => void;
  timeline: (entryId: string) => void;
  rest: (entryId: string) => void;
  howTo: (exerciseId: string) => void;
};

/** A share under a minute still reads as one, never as nothing at all. */
const tookFor = (time: ExerciseTime) => formatHoursMinutes(Math.max(time.seconds, 60));

const slide = LinearTransition.duration(200);

/** An exercise: who does it, how long it took and how long to rest, and its sets under one another. */
export function Exercise({
  entry,
  sets,
  index,
  unit,
  accent,
  supersetLabel,
  time,
  frame,
  previous,
  earlierBest,
  rest,
  live,
  now,
  all,
  inHand,
  reps,
  noted,
  timed,
  hands,
  place,
}: Props) {
  const db = useSQLiteContext();
  const c = useColors();
  const paper = usePaper();
  const { exercise } = entry;
  const { kind } = exercise;
  const labels = setLabels(sets);
  const matches = matchPrevious(sets, previous);
  const recordId = recordSetId(entry.sets, earlierBest, kind);
  // A weight on the body that's typed down to none still has its column till the keys leave it.
  const weighed = inHand?.typing?.field === 'weight' || setFields(exercise, sets).includes('weight');
  const bright = now || all;
  const name = withoutEquipment(exercise.name);
  const equipment = inBrackets(exercise.name);

  const more = useRef<ComponentRef<typeof View>>(null);
  const open = () => {
    const { top, bottom } = more.current!.getBoundingClientRect();
    hands.current.menu(entry.id, { top, bottom });
  };

  return (
    <Animated.View
      ref={(view: Placed | null) => place(entry.id, view)}
      // Fades in once what's below has slid out of its way.
      entering={fadeIn(220).delay(200)}
      exiting={fadeOut(160)}
      layout={LinearTransition.duration(220)}
      style={styles.exercise}>
      <Dimmed dim={!bright} dark={paper.dark}>
        <Lifter exercise={exercise} dark={paper.dark} accent={accent} ready={now} reps={reps} dots />
      </Dimmed>
      <ReorderHandle index={index}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${supersetLabel ? `${supersetLabel}, ` : ''}${exercise.name}`} onPress={open} style={styles.title}>
          <Glides as={now ? 'lift' : null}>
            <Text
              numberOfLines={3}
              maxFontSizeMultiplier={MAX_TEXT_SCALE}
              style={[styles.name, { color: bright ? paper.ink : paper.dim }]}>
              {supersetLabel && <Text style={{ color: c.accent }}>{`${supersetLabel}  `}</Text>}
              {name}
              {equipment && <Text style={[styles.equipment, { color: bright ? paper.dim : paper.faint }]}>{`  ${equipment}`}</Text>}
            </Text>
          </Glides>
        </Pressable>
      </ReorderHandle>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`How To, ${exercise.name}`}
        onPress={() => hands.current.howTo(entry.exercise_id)}
        style={styles.see}
      />
      <Pressable
        ref={more}
        accessibilityRole="button"
        accessibilityLabel={`${exercise.name}, More`}
        onPress={open}
        style={({ pressed }) => [styles.more, { opacity: pressed ? 0.4 : 0.74 }]}>
        <Icon ios="ellipsis" android="more_horiz" size={21} weight="semibold" color={paper.ink} />
      </Pressable>

      {(live || time || !noted) && (
        <View style={styles.pills}>
          {time && (
            <Pill
              title={tookFor(time)}
              label={`Took ${tookFor(time)}`}
              open={timed}
              onPress={() => hands.current.timeline(entry.id)}
            />
          )}
          {live && <Pill title={`Rest ${restTitle(rest)}`} onPress={() => hands.current.rest(entry.id)} />}
          {!noted && <Pill title="Note" onPress={() => hands.current.note(entry.id)} />}
        </View>
      )}
      {time && timed && (
        <Animated.View entering={fadeIn(200).delay(60)} exiting={fadeOut(100)} style={styles.timeline}>
          <ExerciseTimeline time={time} frame={frame} />
        </Animated.View>
      )}
      {noted && (
        <Animated.View layout={slide} style={styles.note}>
          <SavedInput
            value={entry.notes}
            placeholder="Note"
            placeholderTextColor={paper.faint}
            multiline
            scrollEnabled={false}
            autoFocus={entry.notes === ''}
            selectionColor={c.accent}
            maxFontSizeMultiplier={MAX_TEXT_SCALE}
            onSave={(notes) => updateWorkoutExercise(db, entry.id, { notes })}
            style={[styles.noteText, { color: paper.dim }]}
          />
        </Animated.View>
      )}

      <Animated.View layout={slide} style={styles.heads}>
        <Heading title="Set" style={styles.setHead} />
        <Heading title="Previous" style={styles.previousHead} />
        {kind === 'duration' ? (
          <Heading title="Time" style={styles.timeHead} />
        ) : (
          <>
            {/* Weight a machine takes off, weight added to the body, or the weight itself. */}
            {weighed && (
              <Heading title={(isAssisted(exercise) ? '−' : kind === 'bodyweight_reps' ? '+' : '') + unit} style={styles.weightHead} />
            )}
            <Heading title="Reps" style={styles.repsHead} />
          </>
        )}
        <View style={styles.endHead} />
      </Animated.View>
      {sets.map((set, i) => (
        <SetRow
          key={set.id}
          set={set}
          label={labels[i]}
          name={setName(sets, set)}
          exercise={exercise}
          weighed={weighed}
          unit={unit}
          previous={matches.get(set.id)}
          record={set.id === recordId}
          live={live}
          inHand={inHand?.setId === set.id ? inHand : null}
          hands={hands}
          place={place}
        />
      ))}
      <Animated.View layout={slide}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            Haptics.selectionAsync();
            hands.current.addSet(entry.id);
          }}
          style={({ pressed }) => [styles.add, { opacity: pressed ? 0.5 : 1 }]}>
          <View style={styles.plus}>
            <Icon ios="plus" android="add" size={17} weight="medium" color={paper.dim} />
          </View>
          <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.addText, { color: paper.dim }]}>
            Add Set
          </Text>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

/** As good as all there. On Android a canvas goes blank for two frames when a view it's in leaves an opacity of 1. */
const BRIGHT = 0.999;

/** The lifter of an exercise that isn't the one to do stands back in the dark. */
function Dimmed({ dim, dark, children }: { dim: boolean; dark: boolean; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ opacity: withTiming(dim ? (dark ? 0.62 : 0.5) : BRIGHT, { duration: 500 }) }));
  return (
    <Animated.View pointerEvents="none" style={[styles.lifter, style]}>
      {children}
    </Animated.View>
  );
}

function Heading({ title, style }: { title: string; style: object }) {
  const paper = usePaper();
  return (
    <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[styles.head, style, { color: paper.faint }]}>
      {title}
    </Text>
  );
}

/** A small thing about an exercise that opens something; `open` once it has, for one that can. */
function Pill({ title, label, open, onPress }: { title: string; label?: string; open?: boolean; onPress: () => void }) {
  const paper = usePaper();
  const ink = open ? paper.page : paper.ink;
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: withTiming(open ? '180deg' : '0deg', { duration: 240 }) }] }));
  return (
    <PressScale
      accessibilityLabel={label ?? title}
      accessibilityState={open === undefined ? undefined : { expanded: open }}
      hitSlop={{ top: 7, bottom: 7, left: 2.5, right: 2.5 }}
      scale={0.96}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      style={[styles.pill, { backgroundColor: open ? paper.ink : paper.quiet }]}>
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.pillText, { color: ink }, !open && styles.pillQuiet]}>
        {title}
      </Text>
      {open !== undefined && (
        <Animated.View style={[!open && styles.pillQuiet, turn]}>
          <Icon ios="chevron.down" android="expand_more" size={10} weight="semibold" color={ink} />
        </Animated.View>
      )}
    </PressScale>
  );
}

const styles = StyleSheet.create({
  exercise: { paddingBottom: 22 },
  lifter: { position: 'absolute', top: -15, right: 30 },
  // Its name has the room the lifter leaves.
  title: { paddingTop: 12, paddingLeft: 20, marginRight: 148 },
  name: { fontSize: 25, lineHeight: 29, fontWeight: '700', letterSpacing: -0.75 },
  equipment: { fontSize: 16, fontWeight: '500', letterSpacing: -0.2 },
  see: { position: 'absolute', right: 58, top: 0, width: 92, height: 96 },
  more: { position: 'absolute', right: 9, top: 4, width: 48, height: 44, alignItems: 'center', justifyContent: 'center' },
  pills: { flexDirection: 'row', gap: 5, minHeight: 46, paddingTop: 9, paddingBottom: 7, paddingLeft: 20 },
  pill: {
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: 15,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pillText: { fontSize: 14, fontWeight: '500', letterSpacing: -0.14, fontVariant: ['tabular-nums'] },
  pillQuiet: { opacity: 0.82 },
  timeline: { paddingHorizontal: 20, height: 30, justifyContent: 'center' },
  note: { paddingHorizontal: 20, paddingTop: 2, paddingBottom: 4 },
  noteText: { fontSize: 16, lineHeight: 22, letterSpacing: -0.16, padding: 0 },
  heads: { height: HEADS, paddingBottom: 3, flexDirection: 'row', alignItems: 'flex-end' },
  head: { fontSize: 13, lineHeight: 17 },
  setHead: { width: 62, paddingLeft: 20 },
  previousHead: { flex: 1 },
  weightHead: { width: 92, textAlign: 'center' },
  repsHead: { width: 58, textAlign: 'center' },
  timeHead: { width: 150, textAlign: 'center' },
  endHead: { width: 86 },
  add: { height: ROW, paddingLeft: 20, flexDirection: 'row', alignItems: 'center' },
  plus: { width: 42, marginLeft: -3, paddingRight: 3, alignItems: 'flex-start' },
  addText: { fontSize: 17, fontWeight: '500', letterSpacing: -0.17 },
});
