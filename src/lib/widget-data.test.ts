/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { SetTag } from '@/db/types';

import { addDays, startOfDay, startOfWeek } from './days';
import type { TrainingEntry } from './training';
import { widgetData } from './widget-data';

const colors = { light: '#8C1D40', gradient: { base: '#000000', left: '#111111', right: '#222222', low: '#333333' } };
const today = startOfDay(new Date(2026, 10, 6, 12).getTime());
const monday = startOfWeek(today);
const push = { id: 't-push', name: 'Push Day', exercise_names: 'Bench Press, Row' };

const set = (weight_kg: number | null, reps: number | null, done = false, tag: SetTag = 'normal') => ({
  tag,
  weight_kg,
  reps,
  seconds: null,
  completed_at: done ? 1 : null,
});
const entry = (name: string, sets: ReturnType<typeof set>[], superset_id: string | null = null) => ({
  superset_id,
  exercise: { name, kind: 'weight_reps' as const },
  sets,
});

const logged = (at: number) => ({ id: String(at), name: 'Push', started_at: at + 3_600_000, ended_at: at + 7_200_000 }) as TrainingEntry;
const data = (over: Partial<Parameters<typeof widgetData>[0]> = {}) =>
  widgetData({ next: { template: push }, active: null, log: [], today, unit: 'kg', planned: 4, colors, ...over });

describe('widgetData', () => {
  it('points Up Next at starting the template', () => {
    assert.deepEqual(data({ next: { template: push, reason: 'Chest recovered' } }).upNext, {
      label: 'Up Next',
      name: 'Push Day',
      exercises: 'Bench Press, Row',
      reason: 'Chest recovered',
      action: 'Start',
      url: 'dailygoals://start?template=t-push',
    });
  });

  it('leaves the equipment out of the exercises, as the template cards do', () => {
    const template = { ...push, exercise_names: 'Bench Press (Barbell), Overhead Press (Barbell), Dips' };
    assert.equal(data({ next: { template } }).upNext.exercises, 'Bench Press, Overhead Press, Dips');
    const plan = { name: 'Chest', exercise_ids: ['bench'], exercise_names: 'Bench Press (Dumbbell)', muscles: ['chest' as const] };
    assert.equal(data({ next: { plan } }).upNext.exercises, 'Bench Press');
  });

  it('shows no exercises for a template without any', () => {
    assert.equal(data({ next: { template: { ...push, exercise_names: null } } }).upNext.exercises, null);
  });

  it('names the planned day', () => {
    assert.equal(data({ next: { template: push, daysAway: 0 } }).upNext.label, 'Today');
    assert.equal(data({ next: { template: push, daysAway: 1 } }).upNext.label, 'Tomorrow');
  });

  it('opens a planned workout, which has no template', () => {
    const plan = { name: 'Chest', exercise_ids: ['bench'], exercise_names: 'Bench Press', muscles: ['chest' as const] };
    const { upNext } = data({ next: { plan, reason: 'Chest 4 of 12 sets this week' } });
    assert.equal(upNext.name, 'Chest');
    assert.equal(upNext.exercises, 'Bench Press');
    assert.equal(upNext.url, 'dailygoals://start?planned=1');
  });

  it('starts an empty workout with no templates', () => {
    const { upNext } = data({ next: null });
    assert.equal(upNext.name, 'Empty Workout');
    assert.equal(upNext.label, '');
    assert.equal(upNext.url, 'dailygoals://start');
  });

  it('resumes the workout in progress', () => {
    const { upNext } = data({ active: { name: 'Night Workout', exercises: [] } });
    assert.equal(upNext.name, 'Night Workout');
    assert.equal(upNext.label, 'In Progress');
    assert.equal(upNext.action, 'Resume');
    assert.equal(upNext.reason, null);
    assert.equal(upNext.exercises, null);
    assert.equal(upNext.url, 'dailygoals://workout');
  });

  const during = (...exercises: ReturnType<typeof entry>[]) =>
    data({ active: { name: 'Push Day', exercises } }).upNext;

  it('shows the next set of the workout in progress', () => {
    const upNext = during(
      entry('Squat', [set(100, 5, true)]),
      entry('Bench Press', [set(20, 10, true, 'warmup'), set(70, 5, true), set(70, 5), set(70, 5)]),
    );
    assert.equal(upNext.name, 'Bench Press');
    assert.equal(upNext.reason, 'Set 2 of 3 · 70 kg × 5');
  });

  it('names the exercise in progress in full, as the workout does', () => {
    assert.equal(during(entry('Bench Press (Barbell)', [set(70, 5)])).name, 'Bench Press (Barbell)');
  });

  it('names a warm-up', () => {
    assert.equal(during(entry('Bench Press', [set(20, 10, false, 'warmup'), set(70, 5)])).reason, 'Warm-up · 20 kg × 10');
  });

  it('counts drop and failure sets among the working sets, as the workout and the watch number them', () => {
    const sets = [set(20, 10, true, 'warmup'), set(70, 5, true), set(50, 8, false, 'drop'), set(50, 8, false, 'failure')];
    assert.equal(during(entry('Bench Press', sets)).reason, 'Set 2 of 3 · 50 kg × 8');
  });

  it('leaves the key out of the link, which the widget adds from where only it and the app can read', () => {
    assert.doesNotMatch(data().upNext.url, /key=/);
  });

  it('leaves out values that aren’t filled in yet', () => {
    assert.equal(during(entry('Bench Press', [set(null, null)])).reason, 'Set 1 of 1');
  });

  it('moves to whichever exercise of a superset has done fewer sets', () => {
    const upNext = during(
      entry('Bench Press', [set(70, 5, true), set(70, 5)], 'a'),
      entry('Row', [set(60, 8), set(60, 8)], 'a'),
    );
    assert.equal(upNext.name, 'Row');
    assert.equal(upNext.reason, 'Set 1 of 2 · 60 kg × 8');
  });

  it('goes back to the workout’s name once every set is done', () => {
    const upNext = during(entry('Bench Press', [set(70, 5, true)]));
    assert.equal(upNext.name, 'Push Day');
    assert.equal(upNext.reason, null);
  });

  it('marks the days trained this week, Monday first, against the plan', () => {
    const log = [logged(addDays(monday, -7)), logged(monday), logged(monday), logged(addDays(monday, 3))];
    const { week } = data({ log });
    assert.equal(week.start, monday);
    assert.deepEqual(week.days, [true, false, false, true, false, false, false]);
    // Two workouts on Monday are one day.
    assert.equal(week.count, 2);
    assert.equal(week.planned, 4);
  });

  it('lines steps up with the week, Monday first', () => {
    const steps = [
      { day: addDays(today, -6), value: 900 },
      { day: monday, value: 1000 },
      { day: addDays(monday, 1), value: 2000 },
      { day: today, value: 6420 },
    ];
    const { week } = data({ steps, stepGoal: 8000 });
    assert.deepEqual(week.steps, [1000, 2000, 0, 0, 6420, 0, 0]);
    assert.equal(week.stepGoal, 8000);
  });

  it('tells apart steps switched off and steps not read yet', () => {
    assert.equal(data({ steps: null }).week.steps, null);
    assert.equal('steps' in data({ steps: undefined }).week, false);
  });

  it('carries the day it was written and the accent', () => {
    const result = data();
    assert.equal(result.day, today);
    assert.equal(result.colors.fill, '#8C1D40');
    assert.equal(result.colors.left, '#111111');
  });
});
