import type { ReportRequest } from '../../src/lib/ai-protocol';
import type { Db } from './accounts';

/** Reports an account may send in a day: plenty for someone reading answers, too few to fill the database. */
export const REPORTS_A_DAY = 20;

const DAY = 24 * 60 * 60 * 1000;

/**
 * Keeps a reported answer from Claude for a person to read; false when the account has sent its reports for the day.
 * One statement, so two at once can't both take the last one.
 */
export async function keepReport(db: Db, accountId: string, report: ReportRequest, now: number): Promise<boolean> {
  const row = await db
    .prepare(
      `INSERT INTO ai_report (account_id, kind, reason, answer, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5
       WHERE (SELECT COUNT(*) FROM ai_report WHERE account_id = ?1 AND created_at > ?6) < ?7
       RETURNING id`,
    )
    .bind(accountId, report.kind, report.reason, JSON.stringify(report.answer), now, now - DAY, REPORTS_A_DAY)
    .first<{ id: number }>();
  return row !== null;
}
