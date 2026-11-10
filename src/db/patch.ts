import { exclusive } from './transaction';
import type { Db } from './types';

type Value = string | number | null;

/**
 * Updates only the columns in `patch` (and updated_at) on one row. Writing just the changed
 * columns keeps concurrent edits to other columns of the same row, such as weight and reps.
 *
 * It takes its turn in the transaction queue, so it can't be called inside a transaction. That
 * keeps edits in the order they were made: a write is several steps on other threads, and two
 * made a keystroke apart could otherwise land the wrong way round and store the older text.
 */
export async function patchRow(db: Db, table: string, id: string, patch: Record<string, Value | undefined>) {
  const entries = Object.entries(patch).filter((e): e is [string, Value] => e[1] !== undefined);
  if (entries.length === 0) return;
  await exclusive(db, () =>
    db.runAsync(
      `UPDATE ${table} SET ${entries.map(([column]) => `${column} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
      ...entries.map(([, value]) => value),
      Date.now(),
      id,
    ),
  );
}

/** Brings back a soft-deleted row, for Undo. */
export async function restoreRow(db: Db, table: string, id: string): Promise<void> {
  await db.runAsync(`UPDATE ${table} SET deleted_at = NULL, updated_at = ? WHERE id = ?`, Date.now(), id);
}
