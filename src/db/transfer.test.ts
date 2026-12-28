/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseWorkoutCsv } from '@/lib/workout-csv';

import { getExerciseHistory } from './exercises';
import { openTestDb } from './test-db';
import { exportCsv, nameKey, narrowPlan, planImport, runImport, summarize } from './transfer';
import type { SetTag } from './types';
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
    assert.equal(plan.logged.length, 0);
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

  it('reads the help a machine gives as weight taken off', async () => {
    const db = await openTestDb();
    const assisted = file.split('\n')[0] + '\nPull,"1 Jul 2024, 18:05","1 Jul 2024, 19:10",,Pull Up (Assisted),,,0,normal,30,8,,,\n';
    const plan = await planImport(db, parseWorkoutCsv(assisted)!);
    await runImport(db, plan, new Map());
    const history = await getExerciseHistory(db, plan.matched.get(nameKey('Pull Up (Assisted)'))!);
    assert.equal(history[0].sets[0].weight_kg, -30);
  });

  it('skips workouts already logged, so importing twice is safe', async () => {
    const db = await openTestDb();
    await runImport(db, await planImport(db, parseWorkoutCsv(file)!), new Map());
    const again = await planImport(db, parseWorkoutCsv(file)!);
    assert.equal(again.workouts.length, 0);
    assert.equal(again.logged.length, 1);
  });

  it('maps an unknown name to a chosen exercise instead of creating one', async () => {
    const db = await openTestDb();
    const plan = await planImport(db, parseWorkoutCsv(file)!);
    const benchId = plan.matched.get(nameKey('Bench Press (Barbell)'))!;
    await runImport(db, plan, new Map([[nameKey('Zercher Carry (Barbell)'), benchId]]));
    const bench = await getExerciseHistory(db, benchId);
    assert.equal(bench[0].sets.length, 2);
  });

  it('keeps exercises named in any script apart, and finds them again', async () => {
    const db = await openTestDb();
    const [header] = file.split('\n');
    const names = ['Жим лёжа', 'Приседания', 'बेंच प्रेस', 'स्क्वाट', 'ベンチプレス', 'Élévation latérale'];
    const rows = names.map((name, i) => `Push,"28 Jun 2024, 18:05","28 Jun 2024, 19:10",,${name},,,0,normal,${20 + i},5,,,`);
    const csv = [header, ...rows, ''].join('\n');
    const plan = await planImport(db, parseWorkoutCsv(csv)!);
    assert.deepEqual(
      plan.unmatched.map((u) => u.name),
      names,
    );
    await runImport(db, plan, new Map());
    // On another phone's file the accents or the case may differ; it's the same exercise.
    const other = csv.replaceAll('18:05', '20:05').replace('Élévation latérale', 'elevation laterale');
    const again = await planImport(db, parseWorkoutCsv(other)!);
    assert.deepEqual(again.unmatched, []);
    assert.equal(new Set(again.matched.values()).size, names.length);
  });

  it('reads its own file back to the same weights, pounds too', async () => {
    const db = await openTestDb();
    const pounds = file.replaceAll('weight_kg', 'weight_lbs').replace('normal,100,5', 'normal,135,5');
    await runImport(db, await planImport(db, parseWorkoutCsv(pounds)!), new Map());
    const back = parseWorkoutCsv(await exportCsv(db))!;
    assert.equal(back.workouts[0].exercises[0].sets[0].weight_kg, 135 * 0.45359237);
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

describe('reviewing an import', () => {
  const file = (names: string[]) => ({
    source: 'Hevy',
    unitKnown: true,
    workouts: names.map((name, i) => ({
      name,
      notes: '',
      started_at: 1_700_000_000_000 + i * 86_400_000,
      ended_at: 1_700_000_000_000 + i * 86_400_000 + 3_600_000,
      exercises: [
        {
          name: `Odd Lift ${name}`,
          notes: '',
          superset: null,
          sets: [{ tag: 'normal' as SetTag, weight_kg: 50, reps: 5, seconds: null, rpe: null }],
        },
      ],
    })),
  });

  it('keeps the workouts it will skip, to show them', async () => {
    const db = await openTestDb();
    await runImport(db, await planImport(db, file(['A'])), new Map());
    const plan = await planImport(db, file(['A', 'B']));
    assert.deepEqual(plan.logged.map((w) => w.name), ['A']);
    assert.deepEqual(plan.workouts.map((w) => w.name), ['B']);
  });

  it('leaving a workout out leaves its unknown exercises out too', async () => {
    const db = await openTestDb();
    const plan = await planImport(db, file(['A', 'B']));
    const kept = narrowPlan(plan, (w) => w.name === 'B');
    assert.deepEqual(kept.unmatched.map((u) => u.name), ['Odd Lift B']);
    assert.equal(await runImport(db, kept, new Map()), 1);
    const rows = await db.getAllAsync<{ name: string }>(`SELECT name FROM exercise WHERE name LIKE 'Odd Lift%'`);
    assert.deepEqual(rows.map((r) => r.name), ['Odd Lift B']);
  });

  it('totals what will be imported, leaving warm-ups out of the volume', () => {
    const [workout] = file(['A']).workouts;
    workout.exercises[0].sets.push({ tag: 'warmup', weight_kg: 20, reps: 10, seconds: null, rpe: null });
    const summary = summarize([workout]);
    assert.equal(summary.sets, 2);
    assert.equal(summary.exercises, 1);
    assert.equal(summary.volumeKg, 250);
    assert.equal(summary.first, workout.started_at);
  });

  it('reports progress one workout at a time', async () => {
    const db = await openTestDb();
    const seen: [number, number][] = [];
    await runImport(db, await planImport(db, file(['A', 'B', 'C'])), new Map(), (done, total) => seen.push([done, total]));
    assert.deepEqual(seen, [
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
  });

  it('writes nothing when it fails partway', async () => {
    const db = await openTestDb();
    const plan = await planImport(db, file(['A', 'B']));
    await assert.rejects(
      runImport(db, plan, new Map(), (done) => {
        if (done === 1) throw new Error('stop');
      }),
    );
    const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM workout');
    assert.equal(row?.n, 0);
  });
});
