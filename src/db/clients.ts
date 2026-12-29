import { newId } from './id';
import { patchRow } from './patch';
import { freshCopy, getTemplateDraft, writeTemplate, type TemplateDraft } from './templates';
import { exclusive, transaction } from './transaction';
import type { Db, Exercise } from './types';
import { getActiveWorkout, getLastWorkout, getSetsDone } from './workouts';

/** Someone a trainer trains. What they've done is in a database of their own: see `client-db.ts`. */
export type Client = {
  id: string;
  name: string;
  /** When their workout under way began, and when its rest ends: null without one. */
  training_since: number | null;
  rest_ends_at: number | null;
  /** The name of that workout, or else of their last: empty before any, and null till their own database has been read. */
  workout: string | null;
  /** How many of its sets are done, and there are: null without one under way. */
  sets_done: number | null;
  sets_total: number | null;
  /** When their last one began: null during one, and before any. */
  last_at: number | null;
};

const columns = `SELECT id, name, training_since, rest_ends_at, workout, sets_done, sets_total, last_at
  FROM client WHERE deleted_at IS NULL`;

/** A trainer's clients by name. SQLite would put Élodie after Zoë. */
export async function listClients(own: Db): Promise<Client[]> {
  const clients = await own.getAllAsync<Client>(`${columns} ORDER BY created_at`);
  return clients.sort((a, b) => a.name.localeCompare(b.name));
}

export const getClient = (own: Db, id: string): Promise<Client | null> =>
  own.getFirstAsync<Client>(`${columns} AND id = ?`, id);

/** `id` is given for a client whose database was made ready while their name was typed. */
export async function addClient(own: Db, name: string, id = newId()): Promise<string> {
  const now = Date.now();
  await own.runAsync(
    "INSERT INTO client (id, name, workout, created_at, updated_at) VALUES (?, ?, '', ?, ?)",
    id,
    name.trim(),
    now,
    now,
  );
  return id;
}

export async function renameClient(own: Db, id: string, name: string): Promise<void> {
  await patchRow(own, 'client', id, { name: name.trim() || undefined });
}

/** Their database goes once nothing on screen has it: a page of theirs may still be on its way out. */
export async function removeClient(own: Db, id: string): Promise<void> {
  await patchRow(own, 'client', id, { deleted_at: Date.now() });
}

/** Keeps what a client's doing, or did last, with the trainer's own. It isn't a change to the client. */
export async function noteTraining(own: Db, db: Db, id: string): Promise<void> {
  const active = await getActiveWorkout(db);
  const sets = active && (await getSetsDone(db, active.id));
  const last = active ? null : await getLastWorkout(db);
  const now = [
    active?.started_at ?? null,
    active?.rest_ends_at ?? null,
    (active ?? last)?.name ?? '',
    sets?.done ?? null,
    sets?.total ?? null,
    last?.started_at ?? null,
  ];
  await exclusive(own, () =>
    own.runAsync(
      `UPDATE client SET (training_since, rest_ends_at, workout, sets_done, sets_total, last_at) = (?, ?, ?, ?, ?, ?)
       WHERE id = ? AND (training_since, rest_ends_at, workout, sets_done, sets_total, last_at) IS NOT (?, ?, ?, ?, ?, ?)`,
      ...now,
      id,
      ...now,
    ),
  );
}

// ---- What a trainer brings to all of them

/** What an exercise is, the same for everyone. How long it's rested and the unit it's shown in are each client's own. */
type Made = Pick<Exercise, 'id' | 'name' | 'kind' | 'equipment' | 'muscle' | 'deleted_at'>;
const made = 'SELECT id, name, kind, equipment, muscle, deleted_at FROM exercise WHERE is_custom = 1';

async function bring(db: Db, exercises: Made[]): Promise<void> {
  const now = Date.now();
  for (const e of exercises) {
    await db.runAsync(
      `INSERT OR IGNORE INTO exercise (id, name, kind, equipment, muscle, is_custom, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      e.id,
      e.name,
      e.kind,
      e.equipment,
      e.muscle,
      now,
      now,
      e.deleted_at,
    );
  }
}

/** Gives a client every exercise the trainer made, as it is now. One that was deleted for them stays so. */
export async function shareExercises(own: Db, db: Db): Promise<void> {
  const mine = (await own.getAllAsync<Made>(made)).filter((e) => e.deleted_at === null);
  const theirs = new Map((await db.getAllAsync<Made>(made)).map((e) => [e.id, e]));
  const missing = mine.filter((e) => !theirs.has(e.id));
  const changed = mine.filter((e) => {
    const has = theirs.get(e.id);
    return has && (has.name !== e.name || has.kind !== e.kind || has.equipment !== e.equipment || has.muscle !== e.muscle);
  });
  if (missing.length + changed.length === 0) return;
  await transaction(db, async () => {
    await bring(db, missing);
    for (const e of changed) {
      await db.runAsync(
        'UPDATE exercise SET name = ?, kind = ?, equipment = ?, muscle = ?, updated_at = ? WHERE id = ?',
        e.name,
        e.kind,
        e.equipment,
        e.muscle,
        Date.now(),
        e.id,
      );
    }
  });
}

/**
 * Copies the trainer's own templates to a client, in the order given and after those they have. The weights stay
 * behind, as they're the trainer's: the client's own come with their first time.
 */
export async function copyTemplates(own: Db, db: Db, ids: string[]): Promise<void> {
  const drafts = (await Promise.all(ids.map((id) => getTemplateDraft(own, id))))
    .filter((draft): draft is TemplateDraft => draft !== null)
    .map(freshCopy);
  const used = new Set(drafts.flatMap((draft) => draft.exercises.map((e) => e.exercise_id)));
  // Deleted ones too: a template keeps an exercise it had.
  const needed = (await own.getAllAsync<Made>(made)).filter((e) => used.has(e.id));
  await transaction(db, async () => {
    await bring(db, needed);
    for (const draft of drafts) {
      const exercises = draft.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, weight_kg: null })) }));
      await writeTemplate(db, { ...draft, folder_id: null, exercises }, Date.now());
    }
  });
}
