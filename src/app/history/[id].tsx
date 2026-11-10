import { WorkoutBar } from '@/components/workout-bar';

import WorkoutDetailScreen from '../(tabs)/train/history/[id]';

/**
 * A past workout opened from an exercise's page. That page sits above the tabs, so this does too:
 * back returns to the exercise, where the copy inside the Workout tab would leave it behind.
 */
export default function PastWorkoutScreen() {
  return (
    <>
      <WorkoutDetailScreen />
      <WorkoutBar />
    </>
  );
}
