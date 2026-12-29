import * as Haptics from 'expo-haptics';
import { Stack } from 'expo-router';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  LayoutAnimationConfig,
  LinearTransition,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BodyFigure } from '@/components/body/body-figure';
import type { useConfirm } from '@/components/confirm';
import { Picks } from '@/components/empty-workout';
import { timelineFrame } from '@/components/exercise-timeline';
import { Away, GlidePage } from '@/components/glide/glide';
import { usePaper } from '@/components/one/paper';
import { PressScale } from '@/components/press-scale';
import { ReorderArea } from '@/components/reorder';
import { OwnRestDial, RestDial } from '@/components/rest-dial';
import { SavedInput } from '@/components/saved-input';
import { useColors } from '@/constants/theme';
import type { Settings } from '@/db/settings';
import type { WorkoutSet } from '@/db/types';
import { useDb } from '@/db/use-db';
import {
  addExercisesToWorkout,
  addSet,
  moveWorkoutExercise,
  startRest,
  updateWorkout,
  updateWorkoutExercise,
  type WorkoutDetail,
} from '@/db/workouts';
import { pickExercises } from '@/lib/exercise-pick';
import { exerciseTimes } from '@/lib/exercise-time';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeOut } from '@/lib/motion';
import type { Suggestion } from '@/lib/progression';
import { REST_STEP } from '@/lib/rest-times';
import { openHowTo } from '@/lib/set-log';
import { supersetLabels } from '@/lib/set-format';
import { CLEAR, FALL, frameOf, roomFor, type Frame } from '@/lib/table/place';
import { useScreenReader } from '@/lib/use-screen-reader';
import type { VoicePause } from '@/lib/voice-state';

import { Dock, UndoButton } from './dock';
import { Exercise, type Own } from './exercise';
import { Head } from './head';
import { exerciseChoices, setChoices } from './menus';
import { Popover } from './popover';
import type { Anchor, Hands } from './row';
import { useMoves } from './use-moves';
import { useTable } from './use-table';

type Props = {
  /** How large it is, where that's known before it's laid out. */
  size?: { width: number; height: number };
  workout: WorkoutDetail;
  settings: Settings;
  /** Last time's sets, the best set before and what to try, for each exercise. */
  previous: Map<string, WorkoutSet[]> | undefined;
  earlierBest: Map<string, number | null> | undefined;
  targets: Map<string, Suggestion | null> | undefined;
  /** It's running. A finished one is read and put right here, without the button till a number's typed. */
  live: boolean;
  /** The page's confirmation sheet. */
  confirm: ReturnType<typeof useConfirm>[0];
  voicePause: VoicePause | null;
  onClose: () => void;
  onFinish: () => void;
  onDiscard: () => void;
};

/** The whole workout at once: every exercise with its sets, and the button that logs the one in hand. */
export function WorkoutTable({ size: known, ...props }: Props) {
  const paper = usePaper();
  const insets = useSafeAreaInsets();
  const { height: tall } = useWindowDimensions();
  const [size, setSize] = useState(known ?? null);
  // On a sheet there's no status bar to clear.
  const top = Platform.OS === 'ios' && size && size.height < tall ? CLEAR : insets.top;
  return (
    <GlidePage
      name="workout"
      ready={size !== null}
      style={[styles.page, { backgroundColor: paper.page }]}
      onLayout={({ nativeEvent: { layout } }) => {
        const { width, height } = layout;
        // The keyboard takes some of the page's height on some phones: what it covers is still there.
        setSize((was) => (was && was.width === width && height < was.height && Keyboard.isVisible() ? was : { width, height }));
      }}>
      <Stack.Screen options={{ headerShown: false }} />
      {size && <Board {...props} frame={frameOf({ ...size, top, bottom: insets.bottom })} />}
    </GlidePage>
  );
}

const slide = LinearTransition.duration(220);

function Board({
  frame,
  workout,
  settings,
  previous,
  earlierBest,
  targets,
  live,
  confirm,
  voicePause,
  onClose,
  onFinish,
  onDiscard,
}: Omit<Props, 'size'> & { frame: Frame }) {
  const db = useDb();
  const c = useColors();
  const paper = usePaper();
  const still = useReducedMotion();
  const screenReader = useScreenReader();
  const [dragging, setDragging] = useState(false);
  const writing = useWriting();

  const add = () =>
    pickExercises(db, (ids) => addExercisesToWorkout(db, workout.id, ids), {
      around: workout.exercises.map((e) => e.exercise_id),
    });
  const table = useTable({ workout, settings, previous, targets, live, onFinish, onAdd: add });
  const { mode, hand, does } = table;
  const empty = workout.exercises.length === 0;
  const away = writing || dragging || mode === 'idle';
  const { covered, gone, shown, scroller, scrolled, onScroll, onContentSizeChange, content, place, elsewhere } = useMoves({
    frame,
    workout,
    table,
    away,
    still,
  });

  // ---- What's open

  const [menu, setMenu] = useState<{ of: 'set' | 'exercise'; id: string; at: Anchor } | null>(null);
  const [dial, setDial] = useState<{ of: 'workout' } | { of: 'exercise'; id: string } | null>(null);
  const [dialled, setDialled] = useState<string | null>(null);
  /** Whose note has its place, written in or not, and whose time is drawn out. */
  const [noted, setNoted] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(workout.exercises.map((e) => [e.id, e.notes !== ''])),
  );
  const [timed, setTimed] = useState<Record<string, boolean>>({});
  const hasNote = (entry: Props['workout']['exercises'][number]) => noted[entry.id] ?? entry.notes !== '';

  // A menu is placed on the page, which on a sheet isn't at the top of the screen.
  const board = useRef<ComponentRef<typeof View>>(null);
  const openMenu = (of: 'set' | 'exercise', id: string, { top, bottom }: Anchor) => {
    Haptics.selectionAsync();
    // What it does goes by what's stored.
    does.finish();
    const from = board.current?.getBoundingClientRect().top ?? 0;
    setMenu({ of, id, at: { top: top - from, bottom: bottom - from } });
  };
  const hands = useRef<Hands & Own>(nothing);
  useLayoutEffect(() => {
    hands.current = {
      set: (id, at) => openMenu('set', id, at),
      menu: (id, at) => openMenu('exercise', id, at),
      type: does.type,
      previous: does.take,
      check: does.check,
      time: does.time,
      remove: does.remove,
      addSet: (id) => addSet(db, id),
      note: (id) => setNoted({ ...noted, [id]: true }),
      timeline: (id) => setTimed({ ...timed, [id]: !timed[id] }),
      rest: (id) => {
        setDialled(id);
        setDial({ of: 'exercise', id });
      },
      howTo: (exerciseId) => openHowTo(db, exerciseId),
    };
  });
  const about = menu && workout.exercises.find((e) => (menu.of === 'exercise' ? e.id === menu.id : e.sets.some((s) => s.id === menu.id)));
  const aboutSet = menu?.of === 'set' ? about?.sets.find((s) => s.id === menu.id) : undefined;
  const dialEntry = workout.exercises.find((e) => e.id === dialled);

  // ---- What's drawn

  const labels = supersetLabels(workout.exercises);
  const times = exerciseTimes(workout);
  const span = timelineFrame(workout, times);
  const inHand = hand && { setId: hand.set.id, typing: table.typing, since: table.counting };

  const long = frame.height - frame.list;
  /** How much of the table shows, over the button and what's on it: with neither wanted, all of it. */
  const open = useDerivedValue(() => frame.go - frame.list - covered.get() + gone.get() * 130);
  const falls = useAnimatedStyle(() => ({ transform: [{ translateY: open.get() + 4 - FALL }] }));
  const seen = useAnimatedStyle(() => ({ opacity: shown.get() }));
  // The table's rows go on under all that, where a finger can't mean them: this takes it, and moves the table still.
  const guard = useAnimatedStyle(() => ({ transform: [{ translateY: scrolled.get() + open.get() }] }));
  const page = paper.dark ? '0, 0, 0' : '242, 242, 247';

  return (
    <View ref={board} style={styles.fill}>
      <Away by={22} style={[styles.table, { top: frame.list }]}>
        <Animated.View style={[styles.fill, seen]}>
          <ReorderArea
            items={workout.exercises.map((e) => ({ id: e.id, title: e.exercise.name, badge: labels.get(e.id) }))}
            onMove={(id, to) => moveWorkoutExercise(db, id, to)}
            onDragging={setDragging}>
            <Animated.ScrollView
              ref={scroller}
              onScroll={onScroll}
              scrollEventThrottle={16}
              onContentSizeChange={onContentSizeChange}
              contentInsetAdjustmentBehavior="never"
              automaticallyAdjustKeyboardInsets
              keyboardDismissMode="interactive"
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              <Pressable
                accessible={false}
                onPress={() => {
                  Keyboard.dismiss();
                  does.finish();
                }}>
                <View
                  ref={content}
                  style={[
                    styles.content,
                    { paddingBottom: long - roomFor(frame, false) + (live ? 0 : 48) },
                    empty && { minHeight: long, paddingBottom: frame.height - frame.go + FALL },
                  ]}>
                  <SavedInput
                    value={workout.notes}
                    placeholder="Notes"
                    placeholderTextColor={paper.faint}
                    multiline
                    scrollEnabled={false}
                    selectionColor={c.accent}
                    maxFontSizeMultiplier={MAX_TEXT_SCALE}
                    onSave={(notes) => updateWorkout(db, workout.id, { notes })}
                    style={[styles.notes, { color: paper.dim }]}
                  />
                  {/* What's already there when the page opens doesn't animate in; only what's added later. */}
                  <LayoutAnimationConfig skipEntering>
                    {empty && (
                      <Animated.View exiting={fadeOut(160)} style={styles.empty}>
                        <BodyFigure worked={[]} width={112} height={204} />
                        <Picks workoutId={workout.id} surface={paper.quiet} text={paper.ink} />
                      </Animated.View>
                    )}
                    {workout.exercises.map((entry, index) => {
                      const mine = hand?.entry.id === entry.id;
                      return (
                        <Exercise
                          key={entry.id}
                          entry={entry}
                          sets={mine ? table.sets : entry.sets}
                          index={index}
                          unit={entry.exercise.unit ?? settings.unit}
                          accent={settings.accent}
                          supersetLabel={labels.get(entry.id)}
                          time={times.get(entry.id)}
                          frame={span}
                          previous={previous?.get(entry.exercise_id) ?? NONE}
                          earlierBest={earlierBest?.get(entry.exercise_id) ?? null}
                          rest={entry.rest_seconds ?? entry.exercise.rest_seconds ?? settings.default_rest_seconds}
                          live={live}
                          now={mine}
                          all={!live || hand === null}
                          inHand={mine ? inHand : null}
                          reps={table.reps[entry.id] ?? 0}
                          noted={hasNote(entry)}
                          timed={timed[entry.id] ?? false}
                          hands={hands}
                          place={place}
                        />
                      );
                    })}
                  </LayoutAnimationConfig>
                  <Animated.View layout={slide} style={styles.tail}>
                    {!empty && (
                      <Tail title="Add Exercises" color={paper.ink} background={paper.quiet} onPress={add} />
                    )}
                    {live && <Tail title="Discard Workout" color={c.destructive} onPress={onDiscard} />}
                  </Animated.View>
                </View>
              </Pressable>
              <Animated.View style={[styles.guard, { height: long }, guard]}>
                <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={does.finish} />
              </Animated.View>
            </Animated.ScrollView>
          </ReorderArea>
        </Animated.View>
      </Away>

      <View pointerEvents="none" style={[styles.first, { top: frame.list, experimental_backgroundImage: `linear-gradient(rgb(${page}), rgba(${page}, 0))` }]} />
      <View pointerEvents="none" style={[styles.clip, { top: frame.list }]}>
        <Animated.View style={falls}>
          {/* It slows towards its end, so that what goes under it isn't cut off there. */}
          <View
            style={[
              styles.fall,
              {
                experimental_backgroundImage: `linear-gradient(rgba(${page}, 0), rgba(${page}, 0.42) 38%, rgba(${page}, 0.78) 64%, rgba(${page}, 0.95) 84%, rgb(${page}))`,
              },
            ]}
          />
          <View style={{ height: frame.height, backgroundColor: paper.page }} />
        </Animated.View>
      </View>

      <Head
        frame={frame}
        workout={workout}
        settings={settings}
        live={live}
        inHand={hand?.set.id ?? null}
        voicePause={voicePause}
        onClose={onClose}
        onTimer={() => {
          Haptics.selectionAsync();
          setDial({ of: 'workout' });
        }}
        onFinish={onFinish}
      />
      <Away by={30} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <Dock frame={frame} table={table} elsewhere={elsewhere} gone={gone} away={away} />
      </Away>
      <UndoButton frame={frame} covered={covered} gone={gone} />

      {menu && about && (
        <Popover
          key={menu.id}
          anchor={menu.at}
          side={menu.of === 'set' ? 'left' : 'right'}
          high={frame.height}
          onClose={() => setMenu(null)}
          choices={
            aboutSet
              ? setChoices(db, aboutSet, () => does.remove(aboutSet.id))
              : exerciseChoices({
                  db,
                  workout,
                  entry: about,
                  settings,
                  previous: previous?.get(about.exercise_id) ?? NONE,
                  live,
                  noted: hasNote(about),
                  onNoteGone: () => setNoted({ ...noted, [about.id]: false }),
                  confirm,
                  moveInMenu: screenReader,
                })
          }
        />
      )}
      <RestDial
        visible={dial?.of === 'workout'}
        onClose={() => setDial(null)}
        // A rest started by hand is one that's wanted: it opens on a time even when rests are off.
        seconds={settings.default_rest_seconds || 90}
        min={REST_STEP}
        action="Start"
        onDone={(seconds) => startRest(db, workout.id, seconds)}
      />
      {dialEntry && (
        <OwnRestDial
          visible={dial?.of === 'exercise'}
          onClose={() => setDial(null)}
          own={dialEntry.rest_seconds}
          fallback={dialEntry.exercise.rest_seconds ?? settings.default_rest_seconds}
          onChange={(rest_seconds) => updateWorkoutExercise(db, dialEntry.id, { rest_seconds })}
        />
      )}
    </View>
  );
}

function Tail({ title, color, background, onPress }: { title: string; color: string | ReturnType<typeof useColors>['destructive']; background?: string; onPress: () => void }) {
  return (
    <PressScale onPress={onPress} style={[styles.wide, background !== undefined && { backgroundColor: background }]}>
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.wideText, { color }]}>
        {title}
      </Text>
    </PressScale>
  );
}

/** Whether the phone's own keyboard is up, for a name or a note. */
function useWriting(): boolean {
  const [writing, setWriting] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const [show, hide] = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setWriting(true)),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setWriting(false)),
    ];
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return writing;
}

const NONE: WorkoutSet[] = [];
const idle = () => {};
/** What the rows have to call till the page's first effect, before a finger could. */
const nothing: Hands & Own = {
  set: idle,
  type: idle,
  previous: idle,
  check: idle,
  time: idle,
  remove: idle,
  addSet: idle,
  menu: idle,
  note: idle,
  timeline: idle,
  rest: idle,
  howTo: idle,
};

const styles = StyleSheet.create({
  page: { flex: 1, overflow: 'hidden' },
  fill: { flex: 1 },
  table: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  content: { paddingTop: 2 },
  notes: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4, fontSize: 16, lineHeight: 22, letterSpacing: -0.16 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24, paddingHorizontal: 20 },
  tail: { paddingHorizontal: 20, gap: 4 },
  wide: { minHeight: 48, borderRadius: 24, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  wideText: { fontSize: 17, fontWeight: '600', letterSpacing: -0.17 },
  guard: { position: 'absolute', left: 0, right: 0, top: 0 },
  first: { position: 'absolute', left: 0, right: 0, height: 9 },
  clip: { position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  fall: { height: FALL },
});
