import * as Haptics from 'expo-haptics';
import { Keyboard } from 'react-native';

import { useTouched } from '@/components/one/use-touched';
import type { TemplateDraft } from '@/db/templates';
import type { Exercise, Unit } from '@/db/types';
import { entryText, pressKey, startEntry, type Entry, type FieldKind, type Key } from '@/lib/keypad';
import { typedText, typedValue } from '@/lib/one/values';
import { cellAfter, entryOf, withSet } from '@/lib/template-draft';
import { stepBy, stepOf } from '@/lib/table/words';
import { useBack } from '@/lib/use-back';

/** The number the keys are typing. */
export type Edit = { setId: string; field: FieldKind; entry: Entry };

type Props = {
  draft: TemplateDraft;
  latest: () => TemplateDraft | null;
  change: (to: (draft: TemplateDraft) => TemplateDraft) => void;
  exercises: ReadonlyMap<string, Exercise>;
  /** The app's own unit, for an exercise without one. */
  unit: Unit;
};

/** The numbers of a template's sets, typed with the keys. */
export function useTyping({ draft, latest, change, exercises, unit: appUnit }: Props) {
  const { drawn, latest: at, set: setEdit, drop } = useTouched<Edit>();
  const entry = drawn && entryOf(draft, drawn.setId);
  // Its set has gone.
  if (drawn && !entry) drop();
  const edit = entry ? drawn : null;
  const exercise = entry && exercises.get(entry.exercise_id);
  const unit = exercise?.unit ?? appUnit;

  /** A set as the last touch left it, and its exercise. */
  const find = (setId: string) => {
    const now = latest();
    const holder = now && entryOf(now, setId);
    const lift = holder && exercises.get(holder.exercise_id);
    const set = holder?.sets.find((s) => s.id === setId);
    return lift && set ? { set, lift, unit: lift.unit ?? appUnit } : null;
  };

  const type = (setId: string, field: FieldKind) => {
    const found = find(setId);
    if (!found) return;
    Haptics.selectionAsync();
    Keyboard.dismiss();
    setEdit({ setId, field, entry: startEntry(field, typedText(field, found.set, found.unit, found.lift)) });
  };

  const press = (key: Key) => {
    const now = at();
    const found = now && find(now.setId);
    if (!found) return;
    const next = pressKey(now.field, now.entry, key);
    setEdit({ ...now, entry: next });
    change((d) =>
      withSet(d, now.setId, typedValue(now.field, entryText(now.field, next.text), found.unit, found.lift)),
    );
  };

  const step = (direction: 1 | -1) => {
    const now = at();
    const found = now && find(now.setId);
    const changed = found && stepBy(now.field, found.set, direction, found.unit, found.lift);
    if (!changed) return;
    Haptics.selectionAsync();
    change((d) => withSet(d, now.setId, changed));
    // What's typed next takes the place of it.
    setEdit({
      ...now,
      entry: startEntry(now.field, typedText(now.field, { ...found.set, ...changed }, found.unit, found.lift)),
    });
  };

  const next = () => {
    const [now, d] = [at(), latest()];
    const to = now && d && cellAfter(d, exercises, now);
    if (to) type(to.cell.setId, to.cell.field);
  };

  const finish = () => setEdit(null);

  // Android's back leaves the keys before it leaves the page.
  useBack(finish, edit !== null);

  return {
    edit,
    exercise,
    unit,
    set: edit && entry?.sets.find((s) => s.id === edit.setId),
    by: edit && exercise ? stepOf(edit.field, exercise, unit) : 1,
    onto: edit && (cellAfter(draft, exercises, edit)?.onto ?? null),
    does: { type, press, step, next, finish },
  };
}

export type TypingState = ReturnType<typeof useTyping>;
