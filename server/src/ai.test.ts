import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import type { ProgramRequest } from '../../src/lib/ai-protocol';
import { buildProgram, programPrompt, release, reserve, type Ask, type Effort } from './ai';
import { migratedD1, type TestDb } from './test-d1';

const NOW = Date.UTC(2026, 11, 14);

const request: ProgramRequest = {
  goal: 'strength',
  days: 2,
  experience: 'intermediate',
  exercises: [
    { name: 'Deadlift (Barbell)', muscle: 'back', equipment: 'barbell', kind: 'weight_reps' },
    { name: 'Plank', muscle: 'abs', equipment: 'bodyweight', kind: 'duration' },
  ],
};

const program = {
  name: 'Full Body',
  workouts: [{ name: 'Full Body', exercises: [{ exercise: 0, sets: 3, reps: 5, seconds: null, rest_seconds: 180 }] }],
  week: [
    { weekday: 1, workout: 0 },
    { weekday: 4, workout: 0 },
  ],
};

let db: TestDb;

function addAccount(id: string) {
  db.raw
    .prepare(
      `INSERT INTO account (id, google_sub, email, name, given_name, photo, created_at, updated_at)
       VALUES (?, ?, '', '', '', NULL, ?, ?)`,
    )
    .run(id, `none:${id}`, NOW, NOW);
}

const count = () => (db.raw.prepare('SELECT COUNT(*) AS n FROM ai_request').get() as { n: number }).n;

beforeEach(() => {
  db = migratedD1();
  addAccount('a');
  addAccount('b');
});

describe('reserve', () => {
  test('an account without a plan has one free request of each kind', async () => {
    assert.notEqual(await reserve(db, 'a', 'program', NOW), null);
    assert.equal(await reserve(db, 'a', 'program', NOW), null);
    assert.notEqual(await reserve(db, 'a', 'review', NOW), null);
    assert.notEqual(await reserve(db, 'b', 'program', NOW), null);
  });

  test('a request given back can be made again', async () => {
    const id = await reserve(db, 'a', 'program', NOW);
    assert.ok(id);
    await release(db, id);
    assert.notEqual(await reserve(db, 'a', 'program', NOW), null);
  });

  test('goes with the account', async () => {
    await reserve(db, 'a', 'program', NOW);
    db.raw.prepare('DELETE FROM account WHERE id = ?').run('a');
    assert.equal(count(), 0);
  });
});

describe('buildProgram', () => {
  test('answers with the program and counts it', async () => {
    const result = await buildProgram(db, async () => program, 'a', request, NOW);
    assert.equal(result.ok, true);
    assert.equal(result.ok && result.value.name, 'Full Body');
    assert.equal(count(), 1);
  });

  test('asks at medium effort first', async () => {
    const asked: Effort[] = [];
    await buildProgram(db, async (_s, _p, _schema, effort) => (asked.push(effort), program), 'a', request, NOW);
    assert.deepEqual(asked, ['medium']);
  });

  test('asks again at high effort when medium’s answer isn’t a program', async () => {
    const asked: Effort[] = [];
    const ask: Ask = async (_s, _p, _schema, effort) => {
      asked.push(effort);
      return effort === 'high' ? program : { ...program, week: [] };
    };
    const result = await buildProgram(db, ask, 'a', request, NOW);
    assert.equal(result.ok, true);
    assert.deepEqual(asked, ['medium', 'high']);
    assert.equal(count(), 1);
  });

  test('doesn’t count it when neither answer is a program', async () => {
    const result = await buildProgram(db, async () => ({ ...program, week: [] }), 'a', request, NOW);
    assert.deepEqual(result, { ok: false, reason: 'no_answer' });
    assert.equal(count(), 0);
  });

  test('doesn’t count a request that failed', async () => {
    const ask: Ask = async () => {
      throw new Error('overloaded');
    };
    await assert.rejects(buildProgram(db, ask, 'a', request, NOW));
    assert.equal(count(), 0);
  });

  test('doesn’t ask once the account has none left', async () => {
    await buildProgram(db, async () => program, 'a', request, NOW);
    let asked = false;
    const result = await buildProgram(
      db,
      async () => {
        asked = true;
        return program;
      },
      'a',
      request,
      NOW,
    );
    assert.deepEqual(result, { ok: false, reason: 'no_allowance' });
    assert.equal(asked, false);
  });
});

describe('programPrompt', () => {
  test('numbers the exercises and marks timed ones', () => {
    const prompt = programPrompt(request);
    assert.match(prompt, /^Goal: get stronger$/m);
    assert.match(prompt, /^0\. Deadlift \(Barbell\) \(back, barbell\)$/m);
    assert.match(prompt, /^1\. Plank \(abs, bodyweight, timed\)$/m);
  });
});
