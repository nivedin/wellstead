import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, useColorScheme } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeypad } from '@/components/keypad';
import { GO, GoButton } from '@/components/one/controls';
import { REST_BAR_HEIGHT } from '@/components/rest-bar';
import { SetUndo } from '@/components/set-undo';
import { WorkoutBar } from '@/components/workout-bar';
import type { Settings } from '@/db/settings';
import type { SetValues, WorkoutSet } from '@/db/types';
import { logSpokenSet, matchPrevious, type WorkoutDetail } from '@/db/workouts';
import { fadeIn, fadeOut } from '@/lib/motion';
import type { Now } from '@/lib/one/now';
import { filledFrom } from '@/lib/one/values';
import { setName } from '@/lib/one/words';
import { restAfter } from '@/lib/rest-after';
import { scheduleRestAlert } from '@/lib/rest-alert';
import { formatSetWithUnit, hasValues } from '@/lib/set-format';
import { ticked } from '@/lib/set-log';
import { startStopwatch, stopStopwatch, useStopwatch } from '@/lib/stopwatch';
import { formatDuration } from '@/lib/units';

/** What the next set needs under it, to be seen whole over whatever is docked, with the line of what to try. */
export const DOCK_ROOM = 160;

type Props = {
  workout: WorkoutDetail;
  /** The set to do now, the one lit in the table; null once every set is checked. */
  next: Now | null;
  previous: Map<string, WorkoutSet[]> | undefined;
  settings: Settings;
  onFinish: () => void;
};

/**
 * What's docked at the foot of the table: the rest while it runs, else the one large button, and Undo over either.
 * Render it inside the `KeypadArea`.
 */
export function WorkoutDock(props: Props) {
  const { workout } = props;
  const insets = useSafeAreaInsets();
  const dark = useColorScheme() === 'dark';
  const typing = useKeypad().active !== null;
  const resting = workout.rest_ends_at != null;
  const shown = !resting && !typing && workout.exercises.length > 0;
  const bottom = Math.max(insets.bottom + 6, 20);
  // Black by night, as the page is one dark on its own and a lighter one in a sheet.
  const shade = dark
    ? 'linear-gradient(rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.8) 60%)'
    : 'linear-gradient(rgba(242, 242, 247, 0), rgb(242, 242, 247) 60%)';
  return (
    <>
      {shown && (
        <Animated.View
          entering={fadeIn(200)}
          exiting={fadeOut(150)}
          pointerEvents="box-none"
          style={[styles.dock, { paddingBottom: bottom, experimental_backgroundImage: shade }]}>
          <NextButton {...props} />
        </Animated.View>
      )}
      <WorkoutBar />
      <SetUndo above={resting ? REST_BAR_HEIGHT : shown ? bottom + GO - insets.bottom : 0} />
    </>
  );
}

/** Does the next thing, whatever that is: logs the next set, starts or stops its clock, or finishes the workout. */
function NextButton({ workout, next, previous, settings, onFinish }: Props) {
  const db = useSQLiteContext();
  const keypad = useKeypad();
  const timing = useStopwatch(next?.set.id ?? '') !== null;
  if (!next) return <GoButton title="Finish Workout" kind="end" onPress={onFinish} />;

  const { entry, set } = next;
  const { exercise } = entry;
  // Empty fields take last time's.
  const filled = filledFrom(set, matchPrevious(entry.sets, previous?.get(entry.exercise_id) ?? []).get(set.id));

  const log = async (measured: Partial<SetValues> = {}) => {
    ticked();
    const { restEndsAt } = await logSpokenSet(db, {
      workoutId: workout.id,
      setId: set.id,
      values: measured,
      fill: filled,
      kind: exercise.kind,
      restSeconds: restAfter(workout, entry, settings.default_rest_seconds),
    });
    if (restEndsAt != null) scheduleRestAlert(restEndsAt);
  };

  if (exercise.kind === 'duration') {
    return timing ? (
      <GoButton
        title="Stop and Log"
        kind={`${set.id}:stop`}
        onPress={() => {
          // Under a second is a slip, and it waits to be started again.
          const seconds = stopStopwatch(set.id);
          if (seconds != null) log({ seconds });
        }}
      />
    ) : (
      <GoButton
        title={`Start ${setName(entry.sets, set)}`}
        detail={filled.seconds == null ? undefined : formatDuration(filled.seconds)}
        kind={set.id}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          startStopwatch(set.id, filled.seconds, exercise.name);
        }}
      />
    );
  }

  const known = hasValues(filled, exercise.kind);
  return (
    <GoButton
      title={`Log ${setName(entry.sets, set)}`}
      detail={known ? formatSetWithUnit(filled, exercise.kind, exercise.unit ?? settings.unit) : undefined}
      kind={set.id}
      onPress={() => {
        if (known) return log();
        // Nothing to log yet: straight to what's missing.
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        keypad.activate(`${set.id}:reps`);
      }}
    />
  );
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 44, paddingHorizontal: 20 },
});
