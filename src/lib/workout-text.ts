import type { ExerciseKind, SetTag, Unit, WorkoutSet } from '@/db/types';

import { formatSetWithUnit, setLabels } from './set-format';
import { formatHoursMinutes } from './units';

type Workout = {
  name: string;
  started_at: number;
  ended_at: number | null;
  exercises: {
    exercise: { name: string; kind: ExerciseKind; unit?: Unit | null };
    sets: (Pick<WorkoutSet, 'weight_kg' | 'reps' | 'seconds'> & { tag: SetTag })[];
  }[];
};

/** A finished workout as plain text, for sharing: name, date and time, then each exercise's sets. */
export function workoutText(workout: Workout, unit: Unit): string {
  const date = new Date(workout.started_at).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const time = formatHoursMinutes(((workout.ended_at ?? workout.started_at) - workout.started_at) / 1000);
  const lines = [workout.name, `${date} · ${time}`];
  for (const { exercise, sets } of workout.exercises) {
    const labels = setLabels(sets);
    lines.push(
      '',
      exercise.name,
      ...sets.map((set, i) => `${labels[i]}  ${formatSetWithUnit(set, exercise.kind, exercise.unit ?? unit)}`),
    );
  }
  return lines.join('\n');
}
