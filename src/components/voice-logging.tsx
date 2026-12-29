import * as Haptics from 'expo-haptics';
import { useGlobalSearchParams, usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDb } from '@/db/use-db';
import { useActiveWorkout, useQuery, useSettings } from '@/db/use-query';
import { fadeIn, fadeOut } from '@/lib/motion';
import { openWorkout } from '@/lib/open-workout';
import { clearUndo, offerUndo, takeUndo, undoOffered } from '@/lib/undo';
import { type Done, runVoiceCommand } from '@/lib/voice-actions';
import { parseVoiceCommands, type VoiceCommand } from '@/lib/voice-command';
import { hearing } from '@/lib/voice-hearing';
import { listen, speakBack } from '@/lib/voice-listen';
import { voiceLevel } from '@/lib/voice-level';
import { askToFinish, pauseOf, setSpeaking, setVoicePause, showDone, showHeard, useVoiceState } from '@/lib/voice-state';

/** With nothing ticked or said for this long, voice pauses itself, so a forgotten workout doesn't listen all night. */
const IDLE = 20 * 60 * 1000;

/** How long after it a spoken "Undo" still takes back a command, the pill long gone. */
const UNDO_FOR = 30 * 1000;

/** Test builds show what's heard, to tune what's misheard. */
const SHOW_HEARD = process.env.EXPO_PUBLIC_VOICE_DEBUG === '1';

/**
 * Hears what's said while a workout runs and does it, as a hand would, on any screen of the app. The microphone
 * is open only while the app is in front: it closes when the app goes behind or the phone locks, the workout
 * ends, Voice Logging is turned off or it's paused, and opens again when the app comes back. What's said over a
 * client's page is about them, so it's closed there too.
 */
export function VoiceLogging() {
  const db = useDb();
  const settings = useSettings();
  const workoutId = useActiveWorkout()?.id ?? null;
  const pause = pauseOf(useVoiceState(), workoutId);
  const { client } = useGlobalSearchParams<{ client?: string }>();
  const wanted = !!settings?.voice_logging && workoutId != null && pause == null && !client;
  const [front, setFront] = useState(AppState.currentState === 'active');
  // The last set ticked, by hand, by voice or on the watch.
  const lastTicked = useQuery(
    async (db) =>
      workoutId
        ? ((
            await db.getFirstAsync<{ at: number | null }>(
              `SELECT MAX(s.completed_at) AS at FROM workout_set s JOIN workout_exercise e ON e.id = s.workout_exercise_id
               WHERE e.workout_id = ? AND s.deleted_at IS NULL AND e.deleted_at IS NULL`,
              workoutId,
            )
          )?.at ?? null)
        : null,
    [workoutId],
    { tables: ['workout_set'] },
  );
  const [lastSaid, setLastSaid] = useState(0);
  const pathname = usePathname();
  const latest = useRef({ settings, workoutId, pathname });
  useEffect(() => {
    latest.current = { settings, workoutId, pathname };
  });
  // Said back aloud only where the Undo pill can't be seen: on another page.
  const say = (text: string) => {
    if (latest.current.pathname !== '/workout') speakBack(text);
  };

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setFront(state === 'active'));
    return () => subscription.remove();
  }, []);

  // Only in front.
  const stop = useRef<{ workoutId: string; stop: () => void } | null>(null);
  useEffect(() => {
    if (stop.current && (!wanted || !front || stop.current.workoutId !== workoutId)) {
      stop.current.stop();
      stop.current = null;
    }
    if (!wanted || !workoutId || stop.current || !front) return;

    let lastVoice: { done: Done; at: number } | null = null;
    // For test builds: when speech last ended, and what was heard, to show how long a command took after it.
    let quietAt: number | null = null;
    let lastHeard = '';
    let timedAt = 0;
    const timed = async (command: VoiceCommand) => {
      const result = await run(command);
      if (SHOW_HEARD) {
        timedAt = Date.now();
        showHeard(`${lastHeard}\n${quietAt == null ? 'Done while speaking' : `Done ${Date.now() - quietAt} ms after speech`}`);
      }
      return result;
    };
    const run = async (command: VoiceCommand) => {
      const { settings } = latest.current;
      if (!settings) return null;
      setLastSaid(Date.now());
      if (command.type === 'undo') {
        const offered = undoOffered();
        if (lastVoice && (!offered || offered === lastVoice.done.undo) && Date.now() - lastVoice.at < UNDO_FOR) {
          clearUndo();
          await lastVoice.done.undo();
        } else if (!takeUndo()) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          return null;
        }
        lastVoice = null;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        say('Undone');
        return null;
      }
      if (command.type === 'finish') {
        say('Finish workout?');
        askToFinish(workoutId);
        openWorkout(db);
        return null;
      }
      const done = await runVoiceCommand(db, workoutId, command, { settings });
      if (!done) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        return null;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showDone();
      offerUndo(done.undo, done.label);
      say(done.speech);
      lastVoice = { done, at: Date.now() };
      return {
        // Taken back for a surer hearing: its pill goes with it.
        undo: async () => {
          if (undoOffered() === done.undo) clearUndo();
          if (lastVoice?.done === done) lastVoice = null;
          await done.undo();
        },
      };
    };

    const heard = hearing(parseVoiceCommands, timed);
    const stopListening = listen({
      heard: (text, final) => {
        lastHeard = text;
        // The time stays up a moment, over the final text that follows it.
        if (SHOW_HEARD && Date.now() - timedAt > 2000) showHeard(text);
        heard.heard(text, final);
      },
      stopped: () => setVoicePause(workoutId, 'broken'),
      speech: () => {
        quietAt = null;
        setSpeaking(true);
        heard.speech();
      },
      quiet: (at) => {
        quietAt = at;
        setSpeaking(false);
        voiceLevel.set(0);
        heard.quiet();
      },
      level: (value) => voiceLevel.set(value),
    });
    stop.current = {
      workoutId,
      stop: () => {
        heard.stop();
        stopListening();
        setSpeaking(false);
        voiceLevel.set(0);
      },
    };
  }, [wanted, front, workoutId, db]);

  useEffect(
    () => () => {
      stop.current?.stop();
      stop.current = null;
    },
    [],
  );

  // Nothing ticked or said for a while: it pauses itself.
  useEffect(() => {
    if (!wanted || !workoutId) return;
    const timer = setTimeout(() => setVoicePause(workoutId, 'auto'), IDLE);
    return () => clearTimeout(timer);
  }, [wanted, workoutId, lastTicked, lastSaid]);

  // A set ticked by hand wakes it from that.
  const ticked = useRef(lastTicked);
  useEffect(() => {
    if (lastTicked !== ticked.current && pause === 'auto' && workoutId) setVoicePause(workoutId, null);
    ticked.current = lastTicked;
  }, [lastTicked, pause, workoutId]);

  return null;
}

/** In test builds, what was last heard, at the top of the screen for a few seconds. */
export function VoiceHeard() {
  const { heard } = useVoiceState();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!heard) return;
    const timer = setTimeout(() => showHeard(null), 3000);
    return () => clearTimeout(timer);
  }, [heard]);
  if (!SHOW_HEARD || !heard) return null;
  return (
    <Animated.View
      entering={fadeIn(120)}
      exiting={fadeOut(200)}
      pointerEvents="none"
      style={[heardStyles.box, { top: insets.top + 4 }]}>
      <Text style={heardStyles.text} numberOfLines={3}>
        {heard}
      </Text>
    </Animated.View>
  );
}

const heardStyles = StyleSheet.create({
  box: {
    position: 'absolute',
    left: 16,
    right: 16,
    padding: 8,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(0,0,0,0.75)',
  },
  text: { color: '#FFFFFF', fontSize: 13, fontVariant: ['tabular-nums'] },
});
