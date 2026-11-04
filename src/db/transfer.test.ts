/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseWorkoutCsv } from '@/lib/workout-csv';

import { getExerciseHistory } from './exercises';
import { openTestDb } from './test-db';
import { exportCsv, nameKey, planImport, runImport } from './transfer';
import { listHistory } from './workouts';

const file = `title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe
Push,"28 Jun 2024, 18:05","28 Jun 2024, 19:10",,Bench Press (Barbell),,,0,normal,100,5,,,
Push,"28 Jun 2024, 18:05","28 Jun 2024, 19:10",,Pull Up,,,0,normal,,8,,,
Push,"28 Jun 2024, 18:05","28 Jun 2024, 19:10",,Zercher Carry (Barbell),,,0,normal,80,,,30,
`;

describe('import and export', () => {
  it('matches names loosely, suggests close ones, and imports finished workouts', async () => {
    const db = await openTestDb();
    const plan = await planImport(db, parseWorkoutCsv(file)!);
    assert.equal(plan.workouts.length, 1);
    assert.equal(plan.duplicates, 0);
    assert.ok(plan.matched.has(nameKey('Bench Press (Barbell)')));
    assert.ok(plan.matched.has(nameKey('Pull Up')), 'Pull Up matches Pull-Up');
    assert.deepEqual(
      plan.unmatched.map((u) => u.name),
      ['Zercher Carry (Barbell)'],
    );

    assert.equal(await runImport(db, plan, new Map()), 1);
    const [workout] = await listHistory(db);
    assert.equal(workout.name, 'Push');
    assert.equal(workout.set_count, 3);
    const bench = await getExerciseHistory(db, plan.matched.get(nameKey('Bench Press (Barbell)'))!);
    assert.equal(bench[0].sets[0].weight_kg, 100);
    assert.ok(bench[0].sets[0].completed_at != null);
  });

  it('skips workouts already logged, so importing twice is safe', async () => {
    const db = await openTestDb();
    await runImport(db, await planImport(db, parseWorkoutCsv(file)!), new Map());
    const again = await planImport(db, parseWorkoutCsv(file)!);
    assert.equal(again.workouts.length, 0);
    assert.equal(again.duplicates, 1);
  });

  it('maps an unknown name to a chosen exercise instead of creating one', async () => {
    const db = await openTestDb();
    const plan = await planImport(db, parseWorkoutCsv(file)!);
    const benchId = plan.matched.get(nameKey('Bench Press (Barbell)'))!;
    await runImport(db, plan, new Map([[nameKey('Zercher Carry (Barbell)'), benchId]]));
    const bench = await getExerciseHistory(db, benchId);
    assert.equal(bench[0].sets.length, 2);
  });

  it('exports what it imported', async () => {
    const db = await openTestDb();
    await runImport(db, await planImport(db, parseWorkoutCsv(file)!), new Map());
    const back = parseWorkoutCsv(await exportCsv(db))!;
    assert.deepEqual(
      back.workouts[0].exercises.map((e) => e.name),
      ['Bench Press (Barbell)', 'Pull-Up', 'Zercher Carry (Barbell)'],
    );
  });
});
