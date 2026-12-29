import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AmongClients } from '@/components/clients/among';
import { faceAs, nameAs, useToClient } from '@/components/clients/carry';
import { useConfirm } from '@/components/confirm';
import { glide, useGliding } from '@/components/glide/glide';
import { useHeading } from '@/components/glide/to-page';
import { OneAtATime } from '@/components/one/one-at-a-time';
import { usePaper } from '@/components/one/paper';
import { Count } from '@/components/start/count';
import { WorkoutTable } from '@/components/table/table';
import { getClient } from '@/db/clients';
import { clientOf } from '@/db/owner';
import { useDb } from '@/db/use-db';
import { useActiveWorkout, useQuery, useSettings } from '@/db/use-query';
import { addWarmupSets, deleteWorkout, finishWorkout, getWorkoutDetail } from '@/db/workouts';
import { atRest } from '@/lib/at-rest';
import { openFinishPage } from '@/lib/finish-page';
import { saveDrafts } from '@/lib/one/drafts';
import { firstSet, type FirstSet } from '@/lib/one/first-set';
import { useWorkoutPage } from '@/lib/open-workout';
import { useUncovered } from '@/lib/uncovered';
import { useBackOut } from '@/lib/use-back';
import { clearUndo } from '@/lib/undo';
import { pauseOf, useFinishAsked, useVoiceState } from '@/lib/voice-state';
import { getEarlierBests, getPrevious, getTargets, type WorkoutPage } from '@/lib/workout-page';

/**
 * For what comes from earlier workouts: it can't change while this one is open, so it's read once
 * for each list of exercises, and what's showing stays while a longer list loads.
 */
const past = { live: false, keep: true };

/**
 * The workout in progress, or a finished workout when opened with `?id=`. A client's in progress is among those of
 * everyone who's training: each has a page of its own, which another's takes the place of.
 */
export default function WorkoutScreen() {
  const client = clientOf(useDb());
  const { id } = useLocalSearchParams<{ id?: string }>();
  if (client === null || id !== undefined) return <Workout />;
  return <AmongClients client={client}>{(read, size) => <Workout read={read} size={size} />}</AmongClients>;
}

type Props = {
  /** All of it, for a page that was read before it opened. */
  read?: WorkoutPage;
  /** How large the page is, where that's known before it's laid out. */
  size?: { width: number; height: number };
};

function Workout({ read, size }: Props) {
  const db = useDb();
  const theirs = clientOf(db);
  const params = useLocalSearchParams<{ id?: string; count?: string }>();
  const active = useActiveWorkout();
  // Just started, it counts down to its first set, over its page: that set, undefined until it's known, or null once done.
  const [first, setFirst] = useState<FirstSet | null | undefined>(params.count ? undefined : null);
  useWorkoutPage(params.id === undefined, first !== null);
  // Hold on to the id: once finished, the workout is no longer the active one.
  const [id, setId] = useState(params.id ?? read?.workout.id);
  if (!id && active?.id) setId(active.id);
  const found = useQuery((db) => (id ? getWorkoutDetail(db, id) : Promise.resolve(null)), [id]);
  // Finished here, and on its way to the finish page: it stays as it was until that covers it.
  const [leaving, setLeaving] = useState(false);
  // Kept once it's discarded or deleted, so the page closes with its content and not a blank under its header.
  const [held, setHeld] = useState(found ?? read?.workout);
  if (found && found !== held && !leaving) setHeld(found);
  const workout = (leaving ? null : found) ?? held;
  // The screen stays on while the workout is running, as a phone set down between sets shouldn't lock.
  const running = !!id && active?.id === id;
  useEffect(() => {
    if (!running) return;
    // One of its own for each: a client's page is there before the one whose place it takes has gone.
    const tag = `workout-${id}`;
    activateKeepAwakeAsync(tag).catch(() => {});
    return () => {
      deactivateKeepAwake(tag).catch(() => {});
    };
  }, [running, id]);
  const settings = useSettings() ?? read?.settings;
  const live = workout?.ended_at == null;
  const exerciseIds = workout?.exercises.map((e) => e.exercise_id).join(',');
  const previous =
    useQuery(async (db) => (workout ? getPrevious(db, workout) : new Map()), [id, exerciseIds], past) ?? read?.previous;
  const kinds = workout?.exercises.map((e) => `${e.exercise_id}:${e.exercise.kind}`).join(',');
  const earlierBest =
    useQuery(async (db) => (workout ? getEarlierBests(db, workout) : new Map()), [id, kinds], past) ?? read?.earlierBest;
  // A target is rounded to its exercise's own unit, so a change of one asks again.
  const ownUnits = workout?.exercises.map((e) => e.exercise.unit ?? '').join(',');
  const targets =
    useQuery(
      async (db) => (workout && settings ? getTargets(db, workout, settings) : new Map()),
      [id, exerciseIds, live, settings?.training_goal, settings?.unit, ownUnits, workout?.started_at],
      past,
    ) ?? read?.targets;
  const [confirm, confirmSheet] = useConfirm();
  const heading = useHeading();
  const toClient = useToClient();
  const client = useQuery((own) => (theirs ? getClient(own, theirs) : Promise.resolve(null)), [theirs], { tables: ['client'], own: true });
  const gliding = useGliding();

  const discard = async () => {
    if (!workout || !(await confirm({ title: 'Discard workout?', action: 'Discard' }))) return;
    await deleteWorkout(db, workout.id);
  };

  // From the Finish button, or said aloud, which always asks: a mishearing mustn't end a workout.
  const onFinish = async (said = false) => {
    if (!workout || leaving) return;
    // With the keys up, what's typed is of the workout too.
    await saveDrafts();
    // As it's stored: a set logged a moment ago, in the same breath or by a watch, may not have reached the page yet.
    const { exercises } = (await getWorkoutDetail(db, workout.id)) ?? workout;
    const all = exercises.flatMap((e) => e.sets);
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
    await openFinishPage(db, workout.id, client ? toClient(client) : { name: heading(workout.name) });
  };
  const voicePause = pauseOf(useVoiceState(), id);
  // "Finish workout", said on this page or on another that opened it.
  useFinishAsked(workout && live ? workout.id : null, useUncovered(), () => onFinish(true));

  // Nothing to show: the workout was deleted, or there's none in progress to open.
  const gone = id !== undefined && found === null;
  const none = id === undefined && active === null;
  useEffect(() => {
    // The finish page closes them both.
    if ((!gone && !none) || leaving) return;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [gone, none, leaving]);

  /** Back to the page it was opened from, where it goes on. */
  const minimize = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const who = theirs && { [faceAs(theirs)]: true as const, [nameAs(theirs)]: true as const };
    glide({
      from: 'workout',
      to: 'back',
      carry: { name: true, clock: true, lift: true, value: true, go: true, ...who },
      change: () => router.back(),
    });
  };
  useBackOut(minimize, live && first === null);

  // An Undo offered here puts back a set on this page only.
  useEffect(() => clearUndo, []);

  const recalled = workout && previous && workout.exercises.every((e) => previous.has(e.exercise_id));
  if (first === undefined && recalled && settings) setFirst(firstSet(workout, previous, settings.unit));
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
            size={size}
            workout={workout}
            settings={settings}
            previous={previous}
            earlierBest={earlierBest}
            targets={targets}
            confirm={confirm}
            onFinish={onFinish}
            onMinimize={minimize}
            voicePause={voicePause}
          />
        ) : (
          <WorkoutTable
            size={size}
            workout={workout}
            settings={settings}
            previous={previous}
            earlierBest={earlierBest}
            targets={targets}
            live={live}
            confirm={confirm}
            voicePause={voicePause}
            onClose={live ? minimize : () => router.back()}
            onFinish={() => onFinish()}
            onDiscard={discard}
          />
        )}
      </View>
      {first !== null && (
        <Count
          workout={workout ?? null}
          targets={targets}
          first={first}
          unit={settings?.unit ?? 'kg'}
          onBegin={() => setCounting(true)}
          onWarmUp={async () => first && addWarmupSets(db, first.now.entry.id, first.warmups)}
          onStop={async () => workout && deleteWorkout(db, workout.id)}
          onDone={() => {
            setFirst(null);
            // The whole app hears of that: not while the page comes.
            atRest().then(() => router.setParams({ count: undefined }));
          }}
        />
      )}
      {/* It leaves along with the finish page over it: that fades, unless what's on it glides. */}
      {leaving && <Stack.Screen options={{ animation: gliding ? 'none' : 'fade' }} />}
      {confirmSheet}
    </>
  );
}

const styles = StyleSheet.create({ page: { flex: 1 } });
