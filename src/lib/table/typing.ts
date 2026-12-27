import type { Exercise, SetValues, WorkoutSet } from '@/db/types';

import type { FieldKind } from '../keypad';
import { setFields } from '../set-format';

type Lift = Pick<Exercise, 'kind' | 'equipment'>;
type Row = SetValues & Pick<WorkoutSet, 'id'> & Partial<Pick<WorkoutSet, 'completed_at'>>;

/** A number in the table. */
export type Cell = { setId: string; field: FieldKind };

/** Where each number is kept in a set. */
export const column = { weight: 'weight_kg', reps: 'reps', time: 'seconds' } as const;

/**
 * Where the keys go on to from a number, left to right and then down: the set's next number, then the first one of the
 * next set still to do, or in a finished workout of the next set. Null after the last.
 */
export function nextCell(exercise: Lift, sets: Row[], { setId, field }: Cell, live: boolean): Cell | null {
  const fields = setFields(exercise, sets);
  const beside = fields[fields.indexOf(field) + 1];
  if (beside) return { setId, field: beside };
  const below = sets.slice(sets.findIndex((s) => s.id === setId) + 1).find((s) => !live || s.completed_at == null);
  return below ? { setId: below.id, field: fields[0] } : null;
}

/** The first of a set's numbers there's none of yet, left to right: where the keys start. */
export const firstBlank = (exercise: Lift, sets: Row[], values: SetValues): FieldKind | null =>
  setFields(exercise, sets).find((field) => values[column[field]] == null) ?? null;

/** Whether an earlier set of the exercise is still to do: this one is only being filled in, not logged. */
export const isAhead = (sets: Row[], setId: string): boolean =>
  sets.slice(0, sets.findIndex((s) => s.id === setId)).some((s) => s.completed_at == null);
