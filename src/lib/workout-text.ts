import type { ExerciseKind, SetTag, Unit, WorkoutSet } from '@/db/types';

import { formatSet, setLabels } from './set-format';
import { formatHoursMinutes } from './units';

type Workout = {
  name: string;
  started_at: number;
  ended_at: number | null;
  exercises: {
    exercise: { name: string; kind: ExerciseKind };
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
    lines.push('', exercise.name, ...sets.map((set, i) => `${labels[i]}  ${setText(set, exercise.kind, unit)}`));
  }
  return lines.join('\n');
}

/** The app's set text, with the unit after the weight: whoever reads it may not know which. */
function setText(set: Workout['exercises'][number]['sets'][number], kind: ExerciseKind, unit: Unit): string {
  const text = formatSet(set, kind, unit);
  return set.weight_kg ? text.replace(' × ', ` ${unit} × `) : text;
}
