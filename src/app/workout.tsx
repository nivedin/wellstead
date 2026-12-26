import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useConfirm } from '@/components/confirm';
import { OneAtATime } from '@/components/one/one-at-a-time';
import { usePaper } from '@/components/one/paper';
import { Count } from '@/components/start/count';
import { WorkoutTable } from '@/components/table/table';
import { getEarlierBest, getExercise } from '@/db/exercises';
import { getExerciseSessions } from '@/db/recommend';
import type { WorkoutSet } from '@/db/types';
import { useActiveWorkout, useQuery, useSettings } from '@/db/use-query';
import {
  addWarmupSets,
  deleteWorkout,
  finishWorkout,
  getLastStartBefore,
  getPreviousSets,
  getWorkoutDetail,
} from '@/db/workouts';
import { startOfDay } from '@/lib/days';
import { openFinishPage } from '@/lib/finish-page';
import { firstSet, type FirstSet } from '@/lib/one/first-set';
import { endsBreak, suggestTarget, type Suggestion } from '@/lib/progression';
import { cancelRestAlert } from '@/lib/rest-alert';
import { stopStopwatch } from '@/lib/stopwatch';
import { clearUndo } from '@/lib/undo';
import { finishAskedSince, pauseOf, useVoiceState } from '@/lib/voice-state';

/**
 * For what comes from earlier workouts: it can't change while this one is open, so it's read once
 * for each list of exercises, and what's showing stays while a longer list loads.
 */
const past = { live: false, keep: true };

const KEEP_AWAKE = 'workout';

/** The workout in progress, or a finished workout when opened with `?id=`. */
export default function WorkoutScreen() {
  const db = useSQLiteContext();
  const params = useLocalSearchParams<{ id?: string; count?: string }>();
  const active = useActiveWorkout();
  // Hold on to the id: once finished, the workout is no longer the active one.
  const [id, setId] = useState(params.id);
  if (!id && active?.id) setId(active.id);
  const found = useQuery((db) => (id ? getWorkoutDetail(db, id) : Promise.resolve(null)), [id]);
  // Finished here, and on its way to the finish page: it stays as it was until that covers it.
  const [leaving, setLeaving] = useState(false);
  // Kept once it's discarded or deleted, so the page closes with its content and not a blank under its header.
  const [held, setHeld] = useState(found);
  if (found && found !== held && !leaving) setHeld(found);
  const workout = (leaving ? null : found) ?? held;
  // The screen stays on while the workout is running, as a phone set down between sets shouldn't lock.
  const running = !!id && active?.id === id;
  useEffect(() => {
    if (!running) return;
    activateKeepAwakeAsync(KEEP_AWAKE).catch(() => {});
    return () => {
      deactivateKeepAwake(KEEP_AWAKE).catch(() => {});
    };
  }, [running]);
  const settings = useSettings();
  const exerciseIds = workout?.exercises.map((e) => e.exercise_id).join(',') ?? '';
  const previous = useQuery(
    async (db) => {
      const map = new Map<string, WorkoutSet[]>();
      if (!id) return map;
      for (const exerciseId of new Set(exerciseIds.split(',').filter(Boolean))) {
        map.set(exerciseId, await getPreviousSets(db, exerciseId, id));
      }
      return map;
    },
    [id, exerciseIds],
    past,
  );
  const kinds = workout?.exercises.map((e) => `${e.exercise_id}:${e.exercise.kind}`).join(',') ?? '';
  // The best set from earlier workouts, per exercise, for marking a new record.
  const earlierBest = useQuery(
    async (db) => {
      const map = new Map<string, number | null>();
      if (!id) return map;
      for (const pair of new Set(kinds.split(',').filter(Boolean))) {
        const [exerciseId] = pair.split(':');
        map.set(exerciseId, await getEarlierBest(db, exerciseId, id));
      }
      return map;
    },
    [id, kinds],
    past,
  );
  const live = workout?.ended_at == null;
  const started = workout?.started_at;
  const goal = settings?.training_goal;
  const unit = settings?.unit;
  // A target is rounded to its exercise's own unit, so a change of one asks again.
  const ownUnits = workout?.exercises.map((e) => e.exercise.unit ?? '').join(',') ?? '';
  // What to try next, per exercise, while the workout is running.
  const targets = useQuery(
    async (db) => {
      const map = new Map<string, Suggestion | null>();
      if (!id || !live || !goal || !unit || started === undefined) return map;
      const afterBreak = endsBreak(await getLastStartBefore(db, started, id), startOfDay(started));
      for (const exerciseId of new Set(exerciseIds.split(',').filter(Boolean))) {
        const exercise = await getExercise(db, exerciseId);
        if (!exercise) continue;
        const sessions = await getExerciseSessions(db, exerciseId, id);
        map.set(
          exerciseId,
          suggestTarget({ sessions, exercise, goal, unit: exercise.unit ?? unit, now: Date.now(), afterBreak }),
        );
      }
      return map;
    },
    [id, exerciseIds, live, goal, unit, ownUnits, started],
    past,
  );
  const [confirm, confirmSheet] = useConfirm();

  const discard = async () => {
    if (!workout || !(await confirm({ title: 'Discard workout?', action: 'Discard' }))) return;
    await cancelRestAlert();
    await deleteWorkout(db, workout.id);
  };

  // From the Finish button, or said aloud, which always asks: a mishearing mustn't end a workout.
  const onFinish = async (said = false) => {
    if (!workout || leaving) return;
    const all = workout.exercises.flatMap((e) => e.sets);
    const done = all.filter((s) => s.completed_at != null).length;
    if (done === 0) return discard();
    if (done < all.length) {
      const confirmed = await confirm({ title: 'Discard unchecked sets?', action: 'Finish', cancel: 'Keep Logging' });
      if (!confirmed) return;
    } else if (said && !(await confirm({ title: 'Finish workout?', action: 'Finish', cancel: 'Keep Logging' }))) {
      return;
    }
    setLeaving(true);
    try {
      await finishWorkout(db, workout.id);
    } catch (error) {
      setLeaving(false);
      throw error;
    }
    await cancelRestAlert();
    await openFinishPage(db, workout.id);
  };
  const voiceState = useVoiceState();
  const voicePause = pauseOf(voiceState, id);
  // "Finish workout", said on this page or on another that opened it.
  const finishSeen = useRef(voiceState.finishAsked);
  const ready = workout != null && live;
  useEffect(() => {
    if (!ready || !finishAskedSince(finishSeen.current)) return;
    finishSeen.current = voiceState.finishAsked;
    onFinish(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per "Finish workout"
  }, [ready, voiceState.finishAsked]);

  // Nothing to show: the workout was deleted, or there's none in progress to open.
  const gone = id !== undefined && found === null;
  const none = id === undefined && active === null;
  useEffect(() => {
    // The finish page closes them both.
    if ((!gone && !none) || leaving) return;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [gone, none, leaving]);

  // An Undo offered here puts back a set on this page only.
  useEffect(() => clearUndo, []);

  // A stopwatch belongs to a set of a workout still running.
  const ended = found?.ended_at != null;
  useEffect(() => {
    if (ended) stopStopwatch();
  }, [ended]);

  // Just started, it counts down to its first set, over its page: that set, undefined until it's known, or null once done.
  const [first, setFirst] = useState<FirstSet | null | undefined>(params.count ? undefined : null);
  const recalled = workout && previous && workout.exercises.every((e) => previous.has(e.exercise_id));
  if (first === undefined && recalled && settings) setFirst(firstSet(workout, previous, settings.unit, settings.workout_view));
  // Made once it's counting, so the count is there at once.
  const [counting, setCounting] = useState(false);
  const paper = usePaper();

  if ((!workout || !settings) && first === null) return null;

  return (
    <>
      <View
        // Always a view of its own: as it's heard again Android would take the page out of it, and its picture would blink.
        collapsable={false}
        importantForAccessibility={first === null ? 'auto' : 'no-hide-descendants'}
        style={[styles.page, { backgroundColor: paper.page }]}>
        {/* A finished workout is read and put right as a table, whichever way it was logged. */}
        {!workout || !settings || (first !== null && !counting) ? null : live && settings.workout_view === 'one' ? (
          <OneAtATime
            workout={workout}
            settings={settings}
            previous={previous}
            earlierBest={earlierBest}
            targets={targets}
            confirm={confirm}
            onFinish={onFinish}
            voicePause={voicePause}
          />
        ) : (
          <WorkoutTable
            workout={workout}
            settings={settings}
            previous={previous}
            earlierBest={earlierBest}
            targets={targets}
            live={live}
            confirm={confirm}
            voicePause={voicePause}
            onClose={() => {
              if (live) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              router.back();
            }}
            onFinish={() => onFinish()}
            onDiscard={discard}
          />
        )}
      </View>
      {first !== null && (
        <Count
          first={first}
          unit={settings?.unit ?? 'kg'}
          onBegin={() => setCounting(true)}
          onWarmUp={async () => first && addWarmupSets(db, first.now.entry.id, first.warmups)}
          onStop={() => workout && deleteWorkout(db, workout.id)}
          onDone={() => {
            setFirst(null);
            router.setParams({ count: undefined });
          }}
        />
      )}
      {/* It leaves along with the finish page over it, which fades. */}
      {leaving && <Stack.Screen options={{ animation: 'fade' }} />}
      {confirmSheet}
    </>
  );
}

const styles = StyleSheet.create({ page: { flex: 1 } });
