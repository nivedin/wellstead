import type { WorkoutDetail } from '@/db/workouts';

import { setNow, type Now } from '../one/now';
import type { Focus } from '../voice-set';

export const findSet = (workout: WorkoutDetail, setId: string): Now | null => {
  for (const entry of workout.exercises) {
    const set = entry.sets.find((s) => s.id === setId);
    if (set) return { entry, set };
  }
  return null;
};

/** The set to do now in the table: the one being timed, wherever it is, else the next one (`setNow`). */
export function tableNow(workout: WorkoutDetail, focus: Focus | null, timing: string | null): Now | null {
  const timed = timing === null ? null : findSet(workout, timing);
  return timed && timed.set.completed_at == null ? timed : setNow(workout, focus);
}
