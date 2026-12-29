import { use, useEffect, useEffectEvent, useRef, useState, type ComponentRef } from 'react';
import type { View } from 'react-native';
import type Animated from 'react-native-reanimated';
import {
  cancelAnimation,
  Easing,
  ReduceMotion,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useHeld } from '@/components/glide/glide';
import type { WorkoutDetail } from '@/db/workouts';
import { Behind } from '@/lib/behind';
import { covers, HEADS, outOfSight, roomFor, roomOver, standAt, type Frame, type Onto } from '@/lib/table/place';

import type { Placed } from './row';
import type { Table } from './use-table';

type Props = {
  frame: Frame;
  workout: WorkoutDetail;
  table: Table;
  /** The button isn't wanted: a note's being written, an exercise moved, or a finished workout only read. */
  away: boolean;
  still: boolean;
};

/** The way of whatever comes up over the page. */
const carry = Easing.bezier(0.32, 0.72, 0, 1);
const fade = { easing: Easing.linear, reduceMotion: ReduceMotion.Never };

const GLIDE = 480;
/** A set that's been logged is seen done before the table goes on from it. */
const WAITS = 340;

/** What moves on the page: the table to the set in hand, and how much of it what's over the button covers. */
export function useMoves({ frame, workout, table, away, still }: Props) {
  const { mode, hand, corner } = table;
  const typing = mode === 'type';

  const over = covers(frame, { keys: typing, clock: mode === 'rest' || mode === 'hold', line: corner !== null });
  const covered = useSharedValue(over);
  const gone = useSharedValue(away ? 1 : 0);
  const shown = useSharedValue(0);
  useEffect(() => covered.set(withTiming(over, { duration: 380, easing: carry })), [over, covered]);
  useEffect(() => gone.set(withTiming(away ? 1 : 0, { duration: 200, ...fade })), [away, gone]);

  // ---- The table under a finger

  /** The set in hand is where it stands: what glides to it can come. */
  const inPlace = useHeld();
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const scrolled = useSharedValue(0);
  const glide = useSharedValue(0);
  const gliding = useSharedValue(false);
  /** Where the row of the set in hand is in the table, and whether it's out of sight. */
  const row = useSharedValue<number | null>(null);
  const lost = useSharedValue(false);
  const [elsewhere, setElsewhere] = useState(false);

  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => {
      cancelAnimation(glide);
      gliding.set(false);
    },
    onScroll: ({ contentOffset }) => scrolled.set(contentOffset.y),
  });
  useAnimatedReaction(
    () => (gliding.get() ? glide.get() : null),
    (y, before) => {
      if (y !== null && y !== before) scrollTo(scroller, 0, y, false);
    },
  );
  useAnimatedReaction(
    () => {
      const at = row.get();
      // On its way to the set in hand, the table is as good as there.
      if (at === null || gliding.get()) return false;
      return outOfSight(scrolled.get(), roomOver(frame, covered.get()), at, lost.get());
    },
    (now, before) => {
      if (now === before) return;
      lost.set(now);
      scheduleOnRN(setElsewhere, now);
    },
  );

  // ---- Where things are

  const [places] = useState(() => new Map<string, Placed>());
  const [place] = useState(() => (id: string, view: Placed | null) => {
    if (view) places.set(id, view);
    else places.delete(id);
  });
  const content = useRef<ComponentRef<typeof View>>(null);
  /** Where in the table something is, from its top. */
  const at = (id: string | undefined): { top: number; foot: number } | null => {
    const [view, inside] = [id === undefined ? undefined : places.get(id), content.current];
    if (!view || !inside) return null;
    const [own, all] = [view.getBoundingClientRect(), inside.getBoundingClientRect()];
    return { top: own.top - all.top, foot: own.bottom - all.top };
  };

  /** Where each line of the table starts that it can be scrolled to: a name, the headings under it, a set. */
  const lines = () =>
    workout.exercises.flatMap((e) => {
      const [name, ...rows] = [e.id, ...e.sets.map((s) => s.id)].map((id) => at(id)?.top ?? NaN);
      return [name - 2, rows[0] - HEADS, ...rows].filter((top) => top >= 0);
    });

  const measure = () => row.set(at(hand?.set.id)?.top ?? null);

  /** Takes the table to the set in hand, if it isn't in sight: `once` is without a glide. */
  const stand = (onto: Onto, { wait = 0, once = false } = {}) => {
    const [own, end, all] = [at(hand?.set.id), at(hand?.entry.sets.at(-1)?.id), at(hand?.entry.id)];
    if (!own || !end || !all) return;
    const from = scrolled.get();
    const most = Math.max(0, (content.current?.getBoundingClientRect().height ?? 0) - (frame.height - frame.list));
    const y = Math.min(
      most,
      standAt(roomFor(frame, typing), from, { row: own.top, end: end.foot, top: all.top - 2 }, onto, lines()),
    );
    if (Math.abs(y - from) <= 1) return;
    if (once || still) {
      gliding.set(false);
      // A long table is taken there before anything hears of it: the event would go by unseen.
      scrolled.set(y);
      scroller.current?.scrollTo({ y, animated: false });
      return;
    }
    glide.set(from);
    gliding.set(true);
    glide.set(
      withDelay(
        wait,
        withTiming(y, { duration: GLIDE, easing: Easing.inOut(Easing.cubic) }, (finished) => {
          if (!finished) return;
          gliding.set(false);
          scrollTo(scroller, 0, y, false);
        }),
      ),
    );
  };

  const group = hand?.entry.superset_id ?? null;
  const placed = useRef(false);
  const behind = use(Behind);
  const onContentSizeChange = () => {
    if (placed.current) return measure();
    placed.current = true;
    stand(group === null ? 'next' : 'turn', { once: true });
    // Only once it's there: before, the set in hand would be out of sight for a moment, and the button would say so.
    measure();
    inPlace();
    shown.set(behind ? 1 : withTiming(1, { duration: 180, ...fade }));
  };

  const size = `${frame.width}:${frame.height}`;
  const turn = hand?.set.id ?? mode;
  const now = { turn, exercise: hand?.entry.id, group, typing, size };
  const last = useRef(now);
  const move = useEffectEvent(() => {
    const was = last.current;
    last.current = now;
    if (!placed.current) return;
    measure();
    if (away) return;
    if (was.size !== size) return stand('set', { once: true });
    if (typing) {
      if (was.turn !== turn || !was.typing) stand('set');
      return;
    }
    // With the keys put away it stays where it was read, whosever number was typed.
    if (was.turn === turn || was.typing) return;
    stand(was.exercise === now.exercise ? 'set' : group !== null && was.group === group ? 'turn' : 'next', { wait: WAITS });
  });
  const order = workout.exercises.map((e) => `${e.id}:${e.sets.length}`).join();
  useEffect(() => move(), [turn, typing, size, order]);

  return { covered, gone, shown, scroller, scrolled, onScroll, onContentSizeChange, content, place, elsewhere };
}
