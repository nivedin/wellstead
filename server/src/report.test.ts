import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import type { ReportRequest } from '../../src/lib/ai-protocol';
import { keepReport, REPORTS_A_DAY } from './report';
import { migratedD1, type TestDb } from './test-d1';

const NOW = Date.UTC(2026, 11, 15);
const HOUR = 60 * 60 * 1000;

let db: TestDb;

const report: ReportRequest = {
  kind: 'program',
  reason: 'unsafe',
  answer: { name: 'Upper Lower', workouts: [{ name: 'Upper A', exercises: [{ exercise: 'Bench Press (Barbell)', sets: 4 }] }] },
};

const kept = () =>
  db.raw.prepare('SELECT account_id, kind, reason, answer, created_at FROM ai_report').all().map((r) => ({ ...r }));

beforeEach(() => {
  db = migratedD1();
  for (const id of ['a', 'b']) {
    db.raw
      .prepare(
        `INSERT INTO account (id, google_sub, email, name, given_name, photo, created_at, updated_at)
         VALUES (?, ?, '', '', '', NULL, ?, ?)`,
      )
      .run(id, `none:${id}`, NOW, NOW);
  }
});

describe('keepReport', () => {
  test('keeps the answer as the app showed it, and why', async () => {
    assert.equal(await keepReport(db, 'a', report, NOW), true);
    assert.deepEqual(kept(), [
      { account_id: 'a', kind: 'program', reason: 'unsafe', answer: JSON.stringify(report.answer), created_at: NOW },
    ]);
  });

  test('takes twenty a day from an account, then more as the day moves on', async () => {
    for (let i = 0; i < REPORTS_A_DAY; i++) assert.equal(await keepReport(db, 'a', report, NOW + i), true);
    assert.equal(await keepReport(db, 'a', report, NOW + HOUR), false);
    // Another account's aren't counted.
    assert.equal(await keepReport(db, 'b', report, NOW + HOUR), true);
    // A day after the first, it's taken again.
    assert.equal(await keepReport(db, 'a', report, NOW + 24 * HOUR), true);
  });

  test('goes with the account', async () => {
    await keepReport(db, 'a', report, NOW);
    await keepReport(db, 'b', report, NOW);
    db.raw.prepare('DELETE FROM account WHERE id = ?').run('a');
    assert.deepEqual(
      kept().map((r) => (r as { account_id: string }).account_id),
      ['b'],
    );
  });
});
