import { newId } from './id';
import { transaction } from './transaction';
import type { Db, Exercise, SetTag, Template, TemplateExercise, TemplateFolder, TemplateSet } from './types';
import { getPreviousSets, getWorkoutDetail, lastTimeFirst } from './workouts';

const live = 'deleted_at IS NULL';

export type TemplateSummary = Template & { exercise_names: string | null };

export type TemplateDraft = {
  id: string;
  folder_id: string | null;
  name: string;
  notes: string;
  exercises: {
    id: string;
    exercise_id: string;
    superset_id: string | null;
    rest_seconds: number | null;
    notes: string;
    sets: { id: string; tag: SetTag; weight_kg: number | null; reps: number | null; seconds: number | null }[];
  }[];
};

export function newTemplateDraft(folderId: string | null = null): TemplateDraft {
  return { id: newId(), folder_id: folderId, name: '', notes: '', exercises: [] };
}

// Folders

export async function listFolders(db: Db): Promise<TemplateFolder[]> {
  return db.getAllAsync<TemplateFolder>(`SELECT * FROM template_folder WHERE ${live} ORDER BY position`);
}

export async function createFolder(db: Db, name: string): Promise<string> {
  const id = newId();
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO template_folder (id, name, position, created_at, updated_at)
     VALUES (?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM template_folder), ?, ?)`,
    id,
    name.trim(),
    now,
    now,
  );
  return id;
}

export async function renameFolder(db: Db, id: string, name: string): Promise<void> {
  await db.runAsync('UPDATE template_folder SET name = ?, updated_at = ? WHERE id = ?', name.trim(), Date.now(), id);
}

/** Deletes the folder; its templates move out of it rather than being deleted. */
export async function deleteFolder(db: Db, id: string): Promise<void> {
  const now = Date.now();
  await transaction(db, async () => {
    await db.runAsync('UPDATE template SET folder_id = NULL, updated_at = ? WHERE folder_id = ?', now, id);
    await db.runAsync('UPDATE template_folder SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
  });
}

// Templates

export async function listTemplates(db: Db): Promise<TemplateSummary[]> {
  return db.getAllAsync<TemplateSummary>(
    `SELECT t.*,
       (SELECT group_concat(name, ', ') FROM (
          SELECT e.name FROM template_exercise te JOIN exercise e ON e.id = te.exercise_id
          WHERE te.template_id = t.id AND te.deleted_at IS NULL ORDER BY te.position
       )) AS exercise_names
     FROM template t
     WHERE t.deleted_at IS NULL
     ORDER BY t.position`,
  );
}

/**
 * When each template was last done: its latest finished workout started from it, or with its name
 * (a workout saved as the template, or imported).
 */
export async function lastDoneByTemplate(db: Db): Promise<Map<string, number>> {
  const rows = await db.getAllAsync<{ template_id: string; at: number }>(
    `SELECT t.id AS template_id, MAX(w.started_at) AS at FROM template t
     JOIN workout w ON w.template_id = t.id OR w.name = t.name
     WHERE t.deleted_at IS NULL AND w.ended_at IS NOT NULL AND w.deleted_at IS NULL
     GROUP BY t.id`,
  );
  return new Map(rows.map((r) => [r.template_id, r.at]));
}

export async function getTemplateDraft(db: Db, id: string): Promise<TemplateDraft | null> {
  const template = await db.getFirstAsync<Template>(`SELECT * FROM template WHERE id = ? AND ${live}`, id);
  if (!template) return null;
  const exercises = await db.getAllAsync<TemplateExercise>(
    `SELECT * FROM template_exercise WHERE template_id = ? AND ${live} ORDER BY position`,
    id,
  );
  const sets = await db.getAllAsync<TemplateSet>(
    `SELECT * FROM template_set
     WHERE ${live} AND template_exercise_id IN (SELECT id FROM template_exercise WHERE template_id = ? AND ${live})
     ORDER BY position`,
    id,
  );
  return {
    id: template.id,
    folder_id: template.folder_id,
    name: template.name,
    notes: template.notes,
    exercises: exercises.map((te) => ({
      id: te.id,
      exercise_id: te.exercise_id,
      superset_id: te.superset_id,
      rest_seconds: te.rest_seconds,
      notes: te.notes,
      sets: sets
        .filter((s) => s.template_exercise_id === te.id)
        .map(({ id, tag, weight_kg, reps, seconds }) => ({ id, tag, weight_kg, reps, seconds })),
    })),
  };
}

export type TemplatePreview = Omit<TemplateDraft, 'exercises'> & {
  exercises: (TemplateDraft['exercises'][number] & Pick<Exercise, 'name' | 'kind'>)[];
};

/**
 * The template with exercise names and kinds, for showing it before starting. Its sets hold what a
 * workout started from it now would: last time's values first, as `startWorkout` fills them.
 */
export async function getTemplatePreview(db: Db, id: string): Promise<TemplatePreview | null> {
  const draft = await getTemplateDraft(db, id);
  if (!draft) return null;
  const rows = await db.getAllAsync<Pick<Exercise, 'id' | 'name' | 'kind'>>(
    'SELECT id, name, kind FROM exercise WHERE id IN (SELECT exercise_id FROM template_exercise WHERE template_id = ?)',
    id,
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  return {
    ...draft,
    exercises: await Promise.all(
      draft.exercises.map(async (e) => ({
        ...e,
        sets: lastTimeFirst(e.sets, await getPreviousSets(db, e.exercise_id, null)),
        name: byId.get(e.exercise_id)?.name ?? '',
        kind: byId.get(e.exercise_id)?.kind ?? 'weight_reps',
      })),
    ),
  };
}

/** Writes the draft as the template's full contents, keeping row ids that already exist. */
export async function saveTemplate(db: Db, draft: TemplateDraft): Promise<void> {
  const now = Date.now();
  await transaction(db, async () => {
    await db.runAsync(
      `INSERT INTO template (id, folder_id, name, notes, position, created_at, updated_at)
       VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM template), ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         folder_id = excluded.folder_id, name = excluded.name, notes = excluded.notes,
         updated_at = excluded.updated_at, deleted_at = NULL`,
      draft.id,
      draft.folder_id,
      draft.name.trim() || 'Untitled',
      draft.notes,
      now,
      now,
    );

    const keptExercises = draft.exercises.map((e) => e.id);
    await db.runAsync(
      `UPDATE template_set SET deleted_at = ?, updated_at = ?
       WHERE ${live} AND template_exercise_id IN (
         SELECT id FROM template_exercise WHERE template_id = ? AND id NOT IN (SELECT value FROM json_each(?))
       )`,
      now,
      now,
      draft.id,
      JSON.stringify(keptExercises),
    );
    await db.runAsync(
      `UPDATE template_exercise SET deleted_at = ?, updated_at = ?
       WHERE template_id = ? AND ${live} AND id NOT IN (SELECT value FROM json_each(?))`,
      now,
      now,
      draft.id,
      JSON.stringify(keptExercises),
    );

    for (const [position, e] of draft.exercises.entries()) {
      await db.runAsync(
        `INSERT INTO template_exercise (id, template_id, exercise_id, position, superset_id, rest_seconds, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           exercise_id = excluded.exercise_id, position = excluded.position, superset_id = excluded.superset_id,
           rest_seconds = excluded.rest_seconds, notes = excluded.notes, updated_at = excluded.updated_at, deleted_at = NULL`,
        e.id,
        draft.id,
        e.exercise_id,
        position,
        e.superset_id,
        e.rest_seconds,
        e.notes,
        now,
        now,
      );
      await db.runAsync(
        `UPDATE template_set SET deleted_at = ?, updated_at = ?
         WHERE template_exercise_id = ? AND ${live} AND id NOT IN (SELECT value FROM json_each(?))`,
        now,
        now,
        e.id,
        JSON.stringify(e.sets.map((s) => s.id)),
      );
      for (const [setPosition, s] of e.sets.entries()) {
        await db.runAsync(
          `INSERT INTO template_set (id, template_exercise_id, position, tag, weight_kg, reps, seconds, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET
             position = excluded.position, tag = excluded.tag, weight_kg = excluded.weight_kg, reps = excluded.reps,
             seconds = excluded.seconds, updated_at = excluded.updated_at, deleted_at = NULL`,
          s.id,
          e.id,
          setPosition,
          s.tag,
          s.weight_kg,
          s.reps,
          s.seconds,
          now,
          now,
        );
      }
    }
  });
}

export async function moveTemplate(db: Db, id: string, folderId: string | null): Promise<void> {
  await db.runAsync('UPDATE template SET folder_id = ?, updated_at = ? WHERE id = ?', folderId, Date.now(), id);
}

export async function deleteTemplate(db: Db, id: string): Promise<void> {
  const now = Date.now();
  await transaction(db, async () => {
    await db.runAsync(
      `UPDATE template_set SET deleted_at = ?, updated_at = ?
       WHERE ${live} AND template_exercise_id IN (SELECT id FROM template_exercise WHERE template_id = ?)`,
      now,
      now,
      id,
    );
    await db.runAsync(
      `UPDATE template_exercise SET deleted_at = ?, updated_at = ? WHERE template_id = ? AND ${live}`,
      now,
      now,
      id,
    );
    await db.runAsync('UPDATE template SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
  });
}

/** Builds a new template from a workout's exercises and completed sets. */
export async function saveWorkoutAsTemplate(
  db: Db,
  workoutId: string,
  folderId: string | null = null,
): Promise<string | null> {
  const workout = await getWorkoutDetail(db, workoutId);
  if (!workout) return null;
  const supersets = new Map<string, string>();
  const draft = newTemplateDraft(folderId);
  draft.name = workout.name;
  draft.notes = workout.notes;
  draft.exercises = workout.exercises.map((we) => {
    if (we.superset_id && !supersets.has(we.superset_id)) supersets.set(we.superset_id, newId());
    return {
      id: newId(),
      exercise_id: we.exercise_id,
      superset_id: we.superset_id ? supersets.get(we.superset_id)! : null,
      rest_seconds: we.rest_seconds,
      notes: we.notes,
      sets: we.sets.map((s) => ({
        id: newId(),
        tag: s.tag,
        weight_kg: s.weight_kg,
        reps: s.reps,
        seconds: s.seconds,
      })),
    };
  });
  await saveTemplate(db, draft);
  return draft.id;
}
