import { newId } from './id';
import { transaction } from './transaction';
import type { Db } from './types';

const live = 'deleted_at IS NULL';

/** Template ids by weekday (0 is Sunday). Days without one, or whose template has been deleted, are rest days. */
export async function getSchedule(db: Db): Promise<Map<number, string>> {
  const rows = await db.getAllAsync<{ weekday: number; template_id: string }>(
    // Two phones can each plan a day before they sync; the later plan is the one that stands.
    `SELECT weekday, template_id FROM schedule
     WHERE ${live} AND template_id NOT IN (SELECT id FROM template WHERE deleted_at IS NOT NULL) ORDER BY updated_at`,
  );
  return new Map(rows.map((r) => [r.weekday, r.template_id]));
}

/** The planned template's name by weekday (0 is Sunday). A day whose template has been deleted is a rest day. */
export async function getPlannedNames(db: Db): Promise<Map<number, string>> {
  const rows = await db.getAllAsync<{ weekday: number; name: string }>(
    `SELECT s.weekday, t.name FROM schedule s JOIN template t ON t.id = s.template_id
     WHERE s.deleted_at IS NULL AND t.deleted_at IS NULL ORDER BY s.updated_at`,
  );
  return new Map(rows.map((r) => [r.weekday, r.name]));
}

/** Plans a template for a weekday, replacing what was there; null makes it a rest day. */
export async function setScheduleDay(db: Db, weekday: number, templateId: string | null): Promise<void> {
  await transaction(db, () => writeScheduleDay(db, weekday, templateId, Date.now()));
}

/** `setScheduleDay` without its transaction, for a caller that is already inside one. */
export async function writeScheduleDay(db: Db, weekday: number, templateId: string | null, now: number): Promise<void> {
  await db.runAsync(`UPDATE schedule SET deleted_at = ?, updated_at = ? WHERE ${live} AND weekday = ?`, now, now, weekday);
  if (templateId) {
    await db.runAsync(
      'INSERT INTO schedule (id, weekday, template_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      newId(),
      weekday,
      templateId,
      now,
      now,
    );
  }
}
