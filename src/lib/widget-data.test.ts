/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, startOfDay, startOfWeek } from './days';
import type { TrainingEntry } from './training';
import { widgetData } from './widget-data';

const colors = { light: '#8C1D40', gradient: { base: '#000000', left: '#111111', right: '#222222', low: '#333333' } };
const today = startOfDay(new Date(2026, 10, 6, 12).getTime());
const monday = startOfWeek(today);
const push = { id: 't-push', name: 'Push Day', exercise_names: 'Bench Press, Row' };

const logged = (at: number) => ({ id: String(at), name: 'Push', started_at: at + 3_600_000, ended_at: at + 7_200_000 }) as TrainingEntry;
const data = (over: Partial<Parameters<typeof widgetData>[0]> = {}) =>
  widgetData({ next: { template: push }, active: null, log: [], today, colors, ...over });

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

  it('names the planned day', () => {
    assert.equal(data({ next: { template: push, daysAway: 0 } }).upNext.label, 'Today');
    assert.equal(data({ next: { template: push, daysAway: 1 } }).upNext.label, 'Tomorrow');
  });

  it('starts an empty workout with no templates', () => {
    const { upNext } = data({ next: null });
    assert.equal(upNext.name, 'Empty Workout');
    assert.equal(upNext.label, '');
    assert.equal(upNext.url, 'dailygoals://start');
  });

  it('resumes the workout in progress', () => {
    const { upNext } = data({ active: { name: 'Night Workout' } });
    assert.equal(upNext.name, 'Night Workout');
    assert.equal(upNext.label, 'In Progress');
    assert.equal(upNext.action, 'Resume');
    assert.equal(upNext.reason, null);
    assert.equal(upNext.exercises, null);
    assert.equal(upNext.url, 'dailygoals://workout');
  });

  it('marks the days trained this week, Monday first', () => {
    const log = [logged(addDays(monday, -7)), logged(monday), logged(monday), logged(addDays(monday, 3))];
    const { week } = data({ log });
    assert.equal(week.start, monday);
    assert.deepEqual(week.days, [true, false, false, true, false, false, false]);
    assert.equal(week.count, 3);
    assert.equal(week.streak, 2);
  });

  it('carries the day it was written and the accent', () => {
    const result = data();
    assert.equal(result.day, today);
    assert.equal(result.colors.fill, '#8C1D40');
    assert.equal(result.colors.left, '#111111');
  });
});
