import { newId } from '@/db/id';
import type { TemplateDraft } from '@/db/templates';
import type { Exercise } from '@/db/types';

import { setFields } from './set-format';
import { nextCell, type Cell } from './table/typing';

export type DraftExercise = TemplateDraft['exercises'][number];
export type DraftSet = DraftExercise['sets'][number];

/** An exercise left alone in a superset is in none. */
const noneAlone = (exercises: DraftExercise[]): DraftExercise[] =>
  exercises.map((e) =>
    e.superset_id && exercises.filter((other) => other.superset_id === e.superset_id).length < 2
      ? { ...e, superset_id: null }
      : e,
  );

/** The draft with a change to one of its exercises. */
export const withExercise = (draft: TemplateDraft, id: string, patch: Partial<DraftExercise>): TemplateDraft => ({
  ...draft,
  exercises: draft.exercises.map((e) => (e.id === id ? { ...e, ...patch } : e)),
});

/** The draft with a change to one of its sets. The other exercises stay the very same ones. */
export const withSet = (draft: TemplateDraft, setId: string, patch: Partial<DraftSet>): TemplateDraft => ({
  ...draft,
  exercises: draft.exercises.map((e) =>
    e.sets.some((s) => s.id === setId)
      ? { ...e, sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)) }
      : e,
  ),
});

/** With these exercises at its end, a set of each. */
export const withAdded = (draft: TemplateDraft, exerciseIds: string[]): TemplateDraft => ({
  ...draft,
  exercises: [
    ...draft.exercises,
    ...exerciseIds.map((exercise_id) => ({
      id: newId(),
      exercise_id,
      superset_id: null,
      rest_seconds: null,
      notes: '',
      sets: [{ id: newId(), tag: 'normal' as const, weight_kg: null, reps: null, seconds: null }],
    })),
  ],
});

/** With one of its exercises at another place. */
export function withMoved(draft: TemplateDraft, id: string, to: number): TemplateDraft {
  const entry = draft.exercises.find((e) => e.id === id);
  if (!entry) return draft;
  const exercises = draft.exercises.filter((e) => e.id !== id);
  exercises.splice(to, 0, entry);
  return { ...draft, exercises };
}

/** With another exercise in one's place. Its sets and their kinds stay; the old one's numbers and rest don't fit it. */
export const withReplaced = (draft: TemplateDraft, id: string, exerciseId: string): TemplateDraft => ({
  ...draft,
  exercises: draft.exercises.map((e) =>
    e.id === id
      ? {
          ...e,
          exercise_id: exerciseId,
          rest_seconds: null,
          sets: e.sets.map((s) => ({ ...s, weight_kg: null, reps: null, seconds: null })),
        }
      : e,
  ),
});

export const withoutExercise = (draft: TemplateDraft, id: string): TemplateDraft => ({
  ...draft,
  exercises: noneAlone(draft.exercises.filter((e) => e.id !== id)),
});

/** With an exercise in a superset with another, and with all that one's already in one with. */
export function withJoined(draft: TemplateDraft, id: string, otherId: string): TemplateDraft {
  const [entry, other] = [id, otherId].map((each) => draft.exercises.find((e) => e.id === each));
  if (!entry || !other) return draft;
  const group = entry.superset_id ?? newId();
  return {
    ...draft,
    exercises: draft.exercises.map((e) =>
      e.id === id || e.id === otherId || (other.superset_id && e.superset_id === other.superset_id)
        ? { ...e, superset_id: group }
        : e,
    ),
  };
}

/** With an exercise out of its superset. */
export const withParted = (draft: TemplateDraft, id: string): TemplateDraft => ({
  ...draft,
  exercises: noneAlone(draft.exercises.map((e) => (e.id === id ? { ...e, superset_id: null } : e))),
});

/** With one more set of an exercise, as its last. */
export const withOneMore = (draft: TemplateDraft, id: string): TemplateDraft => ({
  ...draft,
  exercises: draft.exercises.map((e) => {
    if (e.id !== id) return e;
    const last = e.sets.at(-1);
    return {
      ...e,
      sets: [
        ...e.sets,
        {
          id: newId(),
          tag: 'normal',
          weight_kg: last?.weight_kg ?? null,
          reps: last?.reps ?? null,
          seconds: last?.seconds ?? null,
        },
      ],
    };
  }),
});

/** Without one of its sets, and how to put that back where it was in whatever the draft has become since. */
export function withoutSet(
  draft: TemplateDraft,
  setId: string,
): { draft: TemplateDraft; back: (now: TemplateDraft) => TemplateDraft } {
  const entry = draft.exercises.find((e) => e.sets.some((s) => s.id === setId));
  if (!entry) return { draft, back: (now) => now };
  const at = entry.sets.findIndex((s) => s.id === setId);
  const set = entry.sets[at];
  return {
    draft: withExercise(draft, entry.id, { sets: entry.sets.filter((s) => s.id !== setId) }),
    back: (now) => ({
      ...now,
      exercises: now.exercises.map((e) =>
        e.id === entry.id && !e.sets.some((s) => s.id === setId)
          ? { ...e, sets: [...e.sets.slice(0, at), set, ...e.sets.slice(at)] }
          : e,
      ),
    }),
  };
}

/** Where a set is: its exercise, as it's planned. */
export const entryOf = (draft: TemplateDraft, setId: string): DraftExercise | undefined =>
  draft.exercises.find((e) => e.sets.some((s) => s.id === setId));

/**
 * Where the keys go on to from a number: the set's next one, then the next set's first, then the next exercise's.
 * `onto` says when that's another set of the same exercise. Null after the last.
 */
export function cellAfter(
  draft: TemplateDraft,
  exercises: ReadonlyMap<string, Pick<Exercise, 'kind' | 'equipment'>>,
  cell: Cell,
): { cell: Cell; onto: 'field' | 'set' | 'exercise' } | null {
  const at = draft.exercises.findIndex((e) => e.sets.some((s) => s.id === cell.setId));
  const entry = draft.exercises[at];
  const exercise = entry && exercises.get(entry.exercise_id);
  if (!exercise) return null;
  const own = nextCell(exercise, entry.sets, cell, false);
  if (own) return { cell: own, onto: own.setId === cell.setId ? 'field' : 'set' };
  for (const later of draft.exercises.slice(at + 1)) {
    const next = exercises.get(later.exercise_id);
    const first = later.sets[0];
    if (next && first) return { cell: { setId: first.id, field: setFields(next, later.sets)[0] }, onto: 'exercise' };
  }
  return null;
}
