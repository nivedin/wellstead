/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isReviewRequest } from '../lib/ai-protocol';
import { addDays } from '../lib/days';

import { findExerciseByName, updateExercise } from './exercises';
import {
  applyReview,
  computeWeekReview,
  finishReview,
  getReviewCard,
  getStoredReview,
  reviewedWeek,
  storeReview,
} from './review';
import { getSchedule, setScheduleDay } from './schedule';
import { deleteTemplate, getTemplateDraft, listTemplates, newTemplateDraft, saveTemplate } from './templates';
import { openTestDb } from './test-db';
import type { Db } from './types';
import {
  addExercisesToWorkout,
  addSet,
  completeSet,
  finishWorkout,
  getWorkoutDetail,
  startWorkout,
  updateSet,
} from './workouts';

const TODAY = Date.now();
const WEEK = reviewedWeek(TODAY);

async function exercise(db: Db, name: string) {
  const found = await findExerciseByName(db, name);
  assert.ok(found, name);
  return found;
}

/** A template of `sets` sets of 8 for each exercise. */
async function template(db: Db, name: string, exerciseIds: string[], sets = 3) {
  const draft = newTemplateDraft();
  await saveTemplate(db, {
    ...draft,
    name,
    exercises: exerciseIds.map((exercise_id) => ({
      id: `${name}-${exercise_id}`,
      exercise_id,
      superset_id: null,
      rest_seconds: 90,
      notes: '',
      sets: Array.from({ length: sets }, (_, i) => ({
        id: `${name}-${exercise_id}-${i}`,
        tag: 'normal' as const,
        weight_kg: 60,
        reps: 8,
        seconds: null,
      })),
    })),
  });
  return (await listTemplates(db)).find((t) => t.name === name)!.id;
}

/** A finished workout on `day` of `kg` × `reps` for each set, from `templateId` if given. */
async function lifted(db: Db, day: number, exerciseId: string, kg: number, reps: number[], templateId?: string) {
  const id = await startWorkout(db);
  await addExercisesToWorkout(db, id, [exerciseId]);
  const [entry] = (await getWorkoutDetail(db, id))!.exercises;
  for (let i = 1; i < reps.length; i++) await addSet(db, entry.id);
  const sets = (await getWorkoutDetail(db, id))!.exercises[0].sets;
  for (const [i, set] of sets.entries()) {
    await updateSet(db, set.id, { weight_kg: kg, reps: reps[i] });
    await completeSet(db, set.id);
  }
  await finishWorkout(db, id);
  const at = day + 18 * 3_600_000;
  await db.runAsync(
    'UPDATE workout SET started_at = ?, ended_at = ?, template_id = ? WHERE id = ?',
    at,
    at + 3_600_000,
    templateId ?? null,
    id,
  );
}

describe('computeWeekReview', () => {
  it('gathers the week, the schedule’s templates and a stalled lift', async () => {
    const db = await openTestDb();
    const bench = await exercise(db, 'Bench Press (Barbell)');
    const upper = await template(db, 'Upper', [bench.id], 4);
    await setScheduleDay(db, 1, upper);
    await setScheduleDay(db, 4, upper);
    // Five sessions over five weeks, no new best in the last three.
    for (const [i, kg] of [100, 105, 100, 102, 104].entries()) {
      await lifted(db, addDays(WEEK, -7 * (4 - i)), bench.id, kg, [5, 5]);
    }

    const week = await computeWeekReview(db, WEEK);
    assert.deepEqual(week.request.schedule, [
      { weekday: 1, template: 0 },
      { weekday: 4, template: 0 },
    ]);
    assert.deepEqual(week.request.templates, [{ name: 'Upper', exercises: [{ exercise: 0, sets: 4, reps: 8 }] }]);
    assert.deepEqual(week.templateIds, [upper]);
    assert.equal(week.exerciseIds[0], bench.id);
    assert.deepEqual(
      week.request.muscles.find((m) => m.muscle === 'chest'),
      { muscle: 'chest', done: 2, planned: 8 },
    );
    assert.equal(week.request.stalls.length, 1);
    assert.deepEqual(week.request.stalls[0].bests, [117, 123, 117, 119, 121]);
    // Thursday wasn't trained either week; Monday was.
    assert.deepEqual(week.request.missed, [4]);
    assert.equal(week.flagged, true);
  });

  it('is a request the server takes, however long a lift has been stuck and a name is', async () => {
    const db = await openTestDb();
    const squat = await exercise(db, 'Squat (Barbell)');
    await updateExercise(db, squat.id, { name: 'Squat '.repeat(20) });
    const full = await template(db, 'Full Body '.repeat(12).trim(), [squat.id]);
    for (const day of [1, 3, 5]) await setScheduleDay(db, day, full);
    for (let w = 0; w < 8; w++) {
      for (const d of [0, 2, 4]) await lifted(db, addDays(WEEK, d - 7 * w), squat.id, 100, [5], full);
    }
    const { flagged, request } = await computeWeekReview(db, WEEK);
    assert.deepEqual([flagged, request.stalls[0].bests.length], [true, 24]);
    assert.ok(isReviewRequest(request));
  });

  it('without a schedule, takes the templates the week’s workouts came from', async () => {
    const db = await openTestDb();
    const squat = await exercise(db, 'Squat (Barbell)');
    const legs = await template(db, 'Legs', [squat.id]);
    await lifted(db, addDays(WEEK, 2), squat.id, 100, [5], legs);
    const week = await computeWeekReview(db, WEEK);
    assert.deepEqual(
      week.request.templates.map((t) => t.name),
      ['Legs'],
    );
    assert.deepEqual(week.request.schedule, []);
    assert.equal(week.request.muscles[0].planned, null);
  });
});

describe('the Today card', () => {
  it('shows once the week has a workout, and stops once the review is dealt with', async () => {
    const db = await openTestDb();
    assert.equal(await getReviewCard(db, WEEK), null);
    const squat = await exercise(db, 'Squat (Barbell)');
    await lifted(db, addDays(WEEK, 1), squat.id, 100, [5]);
    const shown = await getReviewCard(db, WEEK);
    assert.ok(shown);
    await finishReview(db, WEEK, shown);
    assert.equal(await getReviewCard(db, WEEK), null);
  });

  it('keeps the week’s facts and answer as they were', async () => {
    const db = await openTestDb();
    const squat = await exercise(db, 'Squat (Barbell)');
    await lifted(db, addDays(WEEK, 1), squat.id, 100, [5]);
    const week = await computeWeekReview(db, WEEK);
    const review = { changes: [] };
    await storeReview(db, WEEK, week, review);
    await lifted(db, addDays(WEEK, 2), squat.id, 100, [5]);
    assert.deepEqual(await getStoredReview(db, WEEK), { week, review, done: false });
    assert.deepEqual(await getReviewCard(db, WEEK), week);
  });
});

describe('applyReview', () => {
  it('adds and removes sets, swaps an exercise and moves a day, then marks the review done', async () => {
    const db = await openTestDb();
    const bench = await exercise(db, 'Bench Press (Barbell)');
    const incline = await exercise(db, 'Incline Bench Press (Dumbbell)');
    const squat = await exercise(db, 'Squat (Barbell)');
    const upper = await template(db, 'Upper', [bench.id]);
    const lower = await template(db, 'Lower', [squat.id]);
    await setScheduleDay(db, 1, upper);
    await setScheduleDay(db, 4, lower);
    await lifted(db, addDays(WEEK, 0), bench.id, 60, [8]);

    const week = await computeWeekReview(db, WEEK);
    const u = week.templateIds.indexOf(upper);
    const l = week.templateIds.indexOf(lower);
    const b = week.exerciseIds.indexOf(bench.id);
    const s = week.exerciseIds.indexOf(squat.id);
    // The incline press is offered only for a stalled lift, so it's added here as a swap would name it.
    week.exerciseIds.push(incline.id);
    const to = week.exerciseIds.length - 1;

    await applyReview(db, WEEK, week, [
      { kind: 'add_sets', template: l, exercise: s, sets: 2, reason: '' },
      { kind: 'remove_sets', template: u, exercise: b, sets: 1, reason: '' },
      { kind: 'move_day', from: 4, to: 5, reason: '' },
    ]);
    const legs = await getTemplateDraft(db, lower);
    assert.deepEqual(
      legs!.exercises[0].sets.map((set) => [set.reps, set.weight_kg]),
      [
        [8, 60],
        [8, 60],
        [8, 60],
        [8, null],
        [8, null],
      ],
    );
    assert.equal((await getTemplateDraft(db, upper))!.exercises[0].sets.length, 2);
    assert.deepEqual([...(await getSchedule(db))].sort(), [
      [1, upper],
      [5, lower],
    ]);
    assert.equal(await getReviewCard(db, WEEK), null);

    const curl = await exercise(db, 'Lying Leg Curl (Machine)');
    week.exerciseIds.push(curl.id);
    await applyReview(db, WEEK, week, [
      { kind: 'add_exercise', template: l, exercise: week.exerciseIds.length - 1, sets: 3, reps: 12, reason: '' },
    ]);
    const added = (await getTemplateDraft(db, lower))!.exercises;
    assert.deepEqual(
      added.map((e) => [e.exercise_id, e.sets.map((set) => set.reps)]),
      [
        [squat.id, [8, 8, 8, 8, 8]],
        [curl.id, [12, 12, 12]],
      ],
    );

    await applyReview(db, WEEK, week, [{ kind: 'swap', template: u, exercise: b, to, reason: '' }]);
    const swapped = (await getTemplateDraft(db, upper))!.exercises[0];
    assert.equal(swapped.exercise_id, incline.id);
    assert.ok(swapped.sets.every((set) => set.weight_kg === null && set.reps === 8));
  });

  it('moves a workout to a day whose own template has been deleted', async () => {
    const db = await openTestDb();
    const squat = await exercise(db, 'Squat (Barbell)');
    const lower = await template(db, 'Lower', [squat.id]);
    const gone = await template(db, 'Gone', [squat.id]);
    await setScheduleDay(db, 2, lower);
    await setScheduleDay(db, 4, gone);
    await deleteTemplate(db, gone);
    assert.deepEqual([...(await getSchedule(db))], [[2, lower]]);
    const week = await computeWeekReview(db, WEEK);
    await applyReview(db, WEEK, week, [{ kind: 'move_day', from: 2, to: 4, reason: '' }]);
    assert.deepEqual([...(await getSchedule(db))], [[4, lower]]);
  });

  it('leaves a day alone that a workout has been planned on since', async () => {
    const db = await openTestDb();
    const squat = await exercise(db, 'Squat (Barbell)');
    const lower = await template(db, 'Lower', [squat.id]);
    const other = await template(db, 'Other', [squat.id]);
    await setScheduleDay(db, 1, lower);
    const week = await computeWeekReview(db, WEEK);
    await setScheduleDay(db, 4, other);
    await applyReview(db, WEEK, week, [{ kind: 'move_day', from: 1, to: 4, reason: '' }]);
    assert.deepEqual([...(await getSchedule(db))].sort(), [
      [1, lower],
      [4, other],
    ]);
  });
});

describe('reviewedWeek', () => {
  // Monday 2 to Sunday 8 November 2026.
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).getTime();
  const monday = (day: number) => new Date(2026, 10, day).getTime();

  it('is last week until Sunday evening, then the one ending, and stays on it through the next', () => {
    assert.equal(reviewedWeek(at(5, 10)), monday(-5));
    assert.equal(reviewedWeek(at(8, 17, 59)), monday(-5));
    assert.equal(reviewedWeek(at(8, 18)), monday(2));
    assert.equal(reviewedWeek(at(9, 7)), monday(2));
    assert.equal(reviewedWeek(at(14, 23)), monday(2));
  });

  it('is ready when its reminder comes, if that is earlier', () => {
    assert.equal(reviewedWeek(at(8, 11, 30), { hour: 11, minute: 30 }), monday(2));
    assert.equal(reviewedWeek(at(8, 11, 29), { hour: 11, minute: 30 }), monday(-5));
    assert.equal(reviewedWeek(at(8, 18), { hour: 21, minute: 0 }), monday(2));
  });
});
