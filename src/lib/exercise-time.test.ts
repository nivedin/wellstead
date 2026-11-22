/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { openTestDb } from '../db/test-db';
import { planImport, runImport } from '../db/transfer';
import {
  addExercisesToWorkout,
  addSet,
  completeSet,
  deleteSet,
  finishWorkout,
  getWorkoutDetail,
  listHistory,
  startWorkout,
  updateWorkout,
} from '../db/workouts';
import { type ExerciseTime, exerciseTimes } from './exercise-time';
import { parseWorkoutCsv } from './workout-csv';

const start = Date.UTC(2026, 10, 20, 9);
/** `minutes` after the start. */
const at = (minutes: number) => start + minutes * 60_000;

/**
 * A workout from each exercise's checks, in minutes after the start; null is an unchecked set.
 * `supersets` names each grouped exercise's superset.
 */
function workout(
  exercises: Record<string, (number | null)[]>,
  endMinutes: number | null = 60,
  supersets: Record<string, string> = {},
) {
  return {
    started_at: start,
    ended_at: endMinutes == null ? null : at(endMinutes),
    exercises: Object.entries(exercises).map(([id, checks]) => ({
      id,
      superset_id: supersets[id] ?? null,
      sets: checks.map((m) => ({ completed_at: m == null ? null : at(m), deleted_at: null as number | null })),
    })),
  };
}

const minutes = (times: Map<string, ExerciseTime>) =>
  Object.fromEntries([...times].map(([id, time]) => [id, time.seconds / 60]));

describe('exerciseTimes', () => {
  it('gives straight sets the time since the start, then each since the last check', () => {
    const times = exerciseTimes(workout({ bench: [4, 7, 10], row: [14, 17, 20] }));
    assert.deepEqual(minutes(times), { bench: 10, row: 10 });
  });

  it('gives exercises done in turn outside a superset each their own share', () => {
    const times = exerciseTimes(workout({ curl: [2, 6, 10], pushdown: [3, 7, 11] }));
    assert.deepEqual(minutes(times), { curl: 2 + 3 + 3, pushdown: 1 + 1 + 1 });
  });

  it('shares a superset’s time evenly between its exercises', () => {
    const times = exerciseTimes(
      workout({ curl: [3, 7, 11, 15], pushdown: [4, 8, 12, 16], plank: [20] }, 25, { curl: 's', pushdown: 's' }),
    );
    assert.deepEqual(minutes(times), { curl: 8, pushdown: 8, plank: 4 });
  });

  it('shares a superset’s time only among the exercises in it that were timed', () => {
    const times = exerciseTimes(
      workout({ curl: [3, 7], pushdown: [4, 8], fly: [25] }, 25, { curl: 's', pushdown: 's', fly: 's' }),
    );
    assert.deepEqual(minutes(times), { curl: 4, pushdown: 4 });
  });

  it('adds up an exercise come back to after another', () => {
    const times = exerciseTimes(workout({ squat: [5, 10, 30], lunge: [15, 20] }));
    assert.deepEqual(minutes(times), { squat: 5 + 5 + 10, lunge: 5 + 5 });
  });

  it('adds up to the last check', () => {
    const times = exerciseTimes(workout({ a: [3, 9, 31], b: [4, 12], c: [40] }));
    assert.equal(
      [...times.values()].reduce((sum, time) => sum + time.seconds, 0),
      40 * 60,
    );
  });

  it('gives an exercise of one set its own share', () => {
    const times = exerciseTimes(workout({ bench: [5, 10], plank: [13] }));
    assert.deepEqual(minutes(times), { bench: 10, plank: 3 });
  });

  it('counts a check before the start from the start, and none at or after the end', () => {
    // One before the start, as a clock moved back might leave; two after an end corrected to earlier.
    const times = exerciseTimes(workout({ bench: [-5, 10], row: [20, 70], dip: [80] }, 30));
    assert.deepEqual(minutes(times), { bench: 10, row: 10 });
    for (const time of times.values()) assert.ok(time.seconds > 0);
  });

  it('gives nothing to an exercise added after the finish, and leaves the others as they were', () => {
    // Edit Workout stamps what it adds with the end.
    const before = minutes(exerciseTimes(workout({ bench: [5, 10], row: [20, 25] }, 40)));
    const added = minutes(exerciseTimes(workout({ bench: [5, 10], row: [20, 25], squat: [40, 40] }, 40)));
    assert.deepEqual(added, before);
    assert.deepEqual(added, { bench: 10, row: 15 });
  });

  it('gives nothing to a set added after the finish to a timed exercise', () => {
    const times = exerciseTimes(workout({ bench: [5, 10, 40], row: [20, 25] }, 40));
    assert.deepEqual(minutes(times), { bench: 10, row: 15 });
  });

  it('gives nothing when every check was made at one moment, as an import’s are', () => {
    assert.equal(exerciseTimes(workout({ bench: [60, 60], row: [60] })).size, 0);
    assert.equal(exerciseTimes(workout({ bench: [30, 30], row: [30] })).size, 0);
    assert.equal(exerciseTimes(workout({ bench: [45] })).size, 0);
    assert.equal(exerciseTimes(workout({ bench: [] })).size, 0);
  });

  it('times a running workout from its first check', () => {
    assert.deepEqual(minutes(exerciseTimes(workout({ bench: [4, null], row: [] }, null))), { bench: 4 });
    assert.equal(exerciseTimes(workout({ bench: [null] }, null)).size, 0);
  });

  it('leaves out an exercise that took no time', () => {
    // Row checked in the same moment as bench's last set.
    const times = exerciseTimes(workout({ bench: [5, 10], row: [10] }));
    assert.deepEqual(minutes(times), { bench: 10 });
  });

  it('ignores unchecked and deleted sets', () => {
    const w = workout({ bench: [5, null, 10], row: [15, 20] });
    w.exercises[1].sets[1].deleted_at = at(21);
    assert.deepEqual(minutes(exerciseTimes(w)), { bench: 10, row: 5 });
  });

  it('runs on to now in a workout still going', () => {
    const times = exerciseTimes(workout({ bench: [5, 500] }, null));
    assert.deepEqual(minutes(times), { bench: 500 });
  });
});

/** Each exercise's stretch, in minutes after the start. */
const spans = (times: Map<string, ExerciseTime>) =>
  Object.fromEntries(
    [...times].map(([id, time]) => [id, [(time.start - start) / 60_000, (time.end - start) / 60_000]]),
  );

describe('exerciseTimes spans', () => {
  it('runs each exercise from where its first set’s share began to its last check', () => {
    const times = exerciseTimes(workout({ bench: [4, 7, 10], row: [14, 17, 20] }));
    assert.deepEqual(spans(times), { bench: [0, 10], row: [10, 20] });
  });

  it('gives a superset’s exercises the whole group’s stretch', () => {
    const times = exerciseTimes(
      workout({ curl: [3, 7, 11, 15], pushdown: [4, 8, 12, 16], plank: [20] }, 25, { curl: 's', pushdown: 's' }),
    );
    assert.deepEqual(spans(times), { curl: [0, 16], pushdown: [0, 16], plank: [16, 20] });
  });

  it('runs an exercise come back to from its first share to its last check, over the others between', () => {
    const times = exerciseTimes(workout({ squat: [5, 10, 30], lunge: [15, 20] }));
    assert.deepEqual(spans(times), { squat: [0, 30], lunge: [10, 20] });
  });

  it('runs exercises done in turn outside a superset over each other', () => {
    const times = exerciseTimes(workout({ curl: [2, 6, 10], pushdown: [3, 7, 11] }));
    assert.deepEqual(spans(times), { curl: [0, 10], pushdown: [2, 11] });
  });

  it('starts a check before the start at the start, and ends before a set added after the finish', () => {
    const times = exerciseTimes(workout({ bench: [-5, 10, 40], row: [20, 25] }, 40));
    assert.deepEqual(spans(times), { bench: [0, 10], row: [10, 25] });
  });

  it('gives no stretch to an exercise that took no time, or to a workout checked at one moment', () => {
    assert.deepEqual(spans(exerciseTimes(workout({ bench: [5, 10], row: [10] }))), { bench: [0, 10] });
    assert.equal(exerciseTimes(workout({ bench: [60, 60], row: [60] })).size, 0);
  });
});

describe('exerciseTimes on a saved workout', () => {
  it('reads the checks the app makes, leaving out deleted sets', async (t) => {
    const db = await openTestDb();
    t.mock.timers.enable({ apis: ['Date'], now: start });
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['bench-press-barbell', 'squat-barbell']);
    const draft = (await getWorkoutDetail(db, id))!;
    const [bench, squat] = draft.exercises;
    const bench2 = await addSet(db, bench.id);
    const gone = await addSet(db, squat.id);

    t.mock.timers.setTime(at(3));
    await completeSet(db, bench.sets[0].id);
    t.mock.timers.setTime(at(6));
    await completeSet(db, bench2);
    t.mock.timers.setTime(at(10));
    await completeSet(db, squat.sets[0].id);
    t.mock.timers.setTime(at(12));
    await completeSet(db, gone);
    await deleteSet(db, gone);
    await updateWorkout(db, id, { ended_at: at(15) });

    const times = exerciseTimes((await getWorkoutDetail(db, id))!);
    assert.deepEqual(minutes(times), { [bench.id]: 6, [squat.id]: 4 });
  });

  it('gives what Edit Workout adds after the finish no time, and leaves the rest alone', async (t) => {
    const db = await openTestDb();
    t.mock.timers.enable({ apis: ['Date'], now: start });
    const id = await startWorkout(db);
    await addExercisesToWorkout(db, id, ['bench-press-barbell']);
    const [bench] = (await getWorkoutDetail(db, id))!.exercises;
    const bench2 = await addSet(db, bench.id);
    t.mock.timers.setTime(at(5));
    await completeSet(db, bench.sets[0].id);
    t.mock.timers.setTime(at(10));
    await completeSet(db, bench2);
    t.mock.timers.setTime(at(40));
    await finishWorkout(db, id);
    const finished = minutes(exerciseTimes((await getWorkoutDetail(db, id))!));
    assert.deepEqual(finished, { [bench.id]: 10 });

    // A day later, in Edit Workout.
    t.mock.timers.setTime(at(24 * 60));
    await addExercisesToWorkout(db, id, ['squat-barbell']);
    await addSet(db, bench.id);
    const edited = (await getWorkoutDetail(db, id))!;
    const squat = edited.exercises.find((e) => e.id !== bench.id)!;
    assert.ok(squat.sets.every((s) => s.completed_at === at(40)));
    assert.deepEqual(minutes(exerciseTimes(edited)), finished);
  });

  it('gives an imported workout nothing', async () => {
    const db = await openTestDb();
    const csv = `title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe
Push,"28 Jun 2024, 18:05","28 Jun 2024, 19:10",,Bench Press (Barbell),,,0,normal,100,5,,,
Push,"28 Jun 2024, 18:05","28 Jun 2024, 19:10",,Bench Press (Barbell),,,1,normal,100,5,,,
Push,"28 Jun 2024, 18:05","28 Jun 2024, 19:10",,Pull Up,,,0,normal,,8,,,
`;
    await runImport(db, await planImport(db, parseWorkoutCsv(csv)!), new Map());
    const [imported] = await listHistory(db);
    assert.equal(exerciseTimes((await getWorkoutDetail(db, imported.id))!).size, 0);
  });
});
