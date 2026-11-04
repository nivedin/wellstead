import type { Db } from './types';

type Value = string | number | null;

/**
 * Updates only the columns in `patch` (and updated_at) on one row. Writing just the changed
 * columns keeps concurrent edits to other columns of the same row, such as weight and reps.
 */
export async function patchRow(db: Db, table: string, id: string, patch: Record<string, Value | undefined>) {
  const entries = Object.entries(patch).filter((e): e is [string, Value] => e[1] !== undefined);
  if (entries.length === 0) return;
  await db.runAsync(
    `UPDATE ${table} SET ${entries.map(([column]) => `${column} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
    ...entries.map(([, value]) => value),
    Date.now(),
    id,
  );
}
