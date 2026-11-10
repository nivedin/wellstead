import { newId } from './id';
import { transaction } from './transaction';
import type { Db } from './types';

const live = 'deleted_at IS NULL';

/** Template ids by weekday (0 is Sunday); days without one are rest days. */
export async function getSchedule(db: Db): Promise<Map<number, string>> {
  const rows = await db.getAllAsync<{ weekday: number; template_id: string }>(
    // Two phones can each plan a day before they sync; the later plan is the one that stands.
    `SELECT weekday, template_id FROM schedule WHERE ${live} ORDER BY updated_at`,
  );
  return new Map(rows.map((r) => [r.weekday, r.template_id]));
}

/** Plans a template for a weekday, replacing what was there; null makes it a rest day. */
export async function setScheduleDay(db: Db, weekday: number, templateId: string | null): Promise<void> {
  const now = Date.now();
  await transaction(db, async () => {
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
  });
}
