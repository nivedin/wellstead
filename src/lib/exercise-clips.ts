import { nameKey } from '@/db/exercise-library';

import { clips, type Clip } from './motion/clips';

/** Which clip shows each library exercise. Exercises not here show the turnable body. */
const clipFor: Record<string, string> = {
  'Bench Press (Barbell)': 'bench_press',
  'Bench Press (Dumbbell)': 'bench_press_db',
  'Squat (Barbell)': 'squat',
  'Deadlift (Barbell)': 'deadlift',
  'Romanian Deadlift (Barbell)': 'romanian_deadlift',
  'Romanian Deadlift (Dumbbell)': 'romanian_deadlift_db',
  'Overhead Press (Barbell)': 'overhead_press',
  'Bent-Over Row (Barbell)': 'bent_over_row',
  'Lateral Raise (Dumbbell)': 'lateral_raise',
  'Bicep Curl (Dumbbell)': 'bicep_curl',
};

const byKey = new Map(Object.entries(clipFor).map(([name, id]) => [nameKey(name), id]));

/** The clip for an exercise, by its name as the library has it. */
export function exerciseClip(name: string): Clip | null {
  const id = byKey.get(nameKey(name));
  return (id && clips.find((c) => c.id === id)) || null;
}

export const clipNames = Object.keys(clipFor);
