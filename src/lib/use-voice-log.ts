import * as Haptics from 'expo-haptics';
import { useIsFocused } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { Settings } from '@/db/settings';
import type { Db, WorkoutSet } from '@/db/types';
import { getWorkoutDetail, logSpokenSet, matchPrevious, unlogSpokenSet } from '@/db/workouts';

import { restAfter } from './rest-after';
import { cancelRestAlert, scheduleRestAlert } from './rest-alert';
import { formatSetWithUnit } from './set-format';
import { offerUndo } from './undo';
import { parseSpokenSet } from './voice-command';
import { listen } from './voice-listen';
import { spokenValues, voiceTarget } from './voice-set';

/** The workout voice logging was paused for. Kept here, so closing and opening the workout keeps it paused. */
let pausedWorkout: string | null = null;

/**
 * Logs "Log 80 kilos for 8" to the workout's next set while it's running, Voice Logging is on, and its screen is
 * in front of an app that's open: the only time the microphone is. `previous` is last time's sets, per exercise,
 * for what isn't said. Paused, it doesn't listen for the rest of this workout.
 */
export function useVoiceLog(
  workoutId: string | undefined,
  live: boolean,
  previous: Map<string, WorkoutSet[]> | undefined,
  settings: Settings | undefined,
): { shown: boolean; paused: boolean; setPaused: (paused: boolean) => void } {
  const db = useSQLiteContext();
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [paused, setPausedState] = useState(workoutId != null && pausedWorkout === workoutId);
  const latest = useRef({ previous, settings });
  useEffect(() => {
    latest.current = { previous, settings };
  });

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);

  const shown = !!settings?.voice_logging && live && workoutId != null;
  const listening = shown && !paused && focused && active;

  useEffect(() => {
    if (!listening || !workoutId) return;
    // One at a time, each from the workout as it is then, so two said close together fill two sets.
    let queue = Promise.resolve();
    const stop = listen((text) => {
      queue = queue.then(() => logHeard(db, workoutId, text, latest.current)).catch(() => {});
    });
    return stop;
  }, [listening, workoutId, db]);

  const setPaused = (next: boolean) => {
    pausedWorkout = next ? (workoutId ?? null) : null;
    setPausedState(next);
  };
  return { shown, paused, setPaused };
}

async function logHeard(
  db: Db,
  workoutId: string,
  text: string,
  { previous, settings }: { previous?: Map<string, WorkoutSet[]>; settings?: Settings },
) {
  const spoken = parseSpokenSet(text);
  if (!spoken || !settings) return;
  const workout = await getWorkoutDetail(db, workoutId);
  if (!workout || workout.ended_at != null) return;
  const target = voiceTarget(workout);
  if (!target) return;
  const { entry, set } = target;
  const unit = entry.exercise.unit ?? settings.unit;
  const values = spokenValues(spoken, entry.exercise, unit);
  if (!values) return;
  const last = matchPrevious(entry.sets, previous?.get(entry.exercise_id) ?? []).get(set.id);

  const log = await logSpokenSet(db, {
    workoutId,
    setId: set.id,
    values,
    fill: { weight_kg: last?.weight_kg ?? null, reps: last?.reps ?? null, seconds: last?.seconds ?? null },
    kind: entry.exercise.kind,
    restSeconds: restAfter(workout, entry, settings.default_rest_seconds),
  });
  if (log.restEndsAt != null) scheduleRestAlert(log.restEndsAt);
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

  const logged = {
    weight_kg: values.weight_kg ?? set.weight_kg ?? last?.weight_kg ?? null,
    reps: values.reps ?? set.reps ?? last?.reps ?? null,
    seconds: values.seconds ?? set.seconds ?? last?.seconds ?? null,
  };
  offerUndo(async () => {
    await unlogSpokenSet(db, log);
    if (log.restEndsAt == null) return;
    const before = log.restBefore.ends_at;
    if (before != null && before > Date.now()) scheduleRestAlert(before);
    else cancelRestAlert();
  }, formatSetWithUnit(logged, entry.exercise.kind, unit));
}
