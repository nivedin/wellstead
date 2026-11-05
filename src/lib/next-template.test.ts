/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { nextTemplate, plannedTemplate } from './next-template';

const day = 86_400_000;
const now = 100 * day;
const old = 0;
const t = (id: string, created_at = old) => ({ id, created_at });

describe('nextTemplate', () => {
  it('picks the template done longest ago in the rotation', () => {
    const templates = [t('push'), t('pull'), t('legs')];
    const lastDone = new Map([
      ['push', now - 3 * day],
      ['pull', now - 2 * day],
      ['legs', now - 1 * day],
    ]);
    assert.equal(nextTemplate(templates, lastDone, now)?.id, 'push');
  });

  it('puts a new template first, but skips ones untouched for a month', () => {
    const templates = [t('abandoned'), t('push'), t('legs', now - 5 * day)];
    const lastDone = new Map([
      ['abandoned', now - 60 * day],
      ['push', now - 1 * day],
    ]);
    assert.equal(nextTemplate(templates, lastDone, now)?.id, 'legs');
    assert.equal(nextTemplate(templates.slice(0, 2), lastDone, now)?.id, 'push');
  });

  it('falls back to the first template, or none', () => {
    assert.equal(nextTemplate([t('a'), t('b')], new Map(), now)?.id, 'a');
    assert.equal(nextTemplate([], new Map(), now), null);
  });
});

describe('plannedTemplate', () => {
  // Wednesday 4 November 2026, 10:00.
  const wednesday = new Date(2026, 10, 4, 10).getTime();
  const [sun, , , wed, thu, fri] = [0, 1, 2, 3, 4, 5];
  const push = t('push');
  const pull = t('pull');
  const legs = t('legs');
  const templates = [push, pull, legs];
  const none = new Map<string, number>();

  it('has nothing to say without a schedule', () => {
    assert.equal(plannedTemplate(templates, new Map(), none, wednesday), null);
  });

  it("picks today's template", () => {
    const schedule = new Map([
      [wed, 'pull'],
      [fri, 'legs'],
    ]);
    assert.deepEqual(plannedTemplate(templates, schedule, none, wednesday), { template: pull, daysAway: 0 });
  });

  it('looks ahead on a rest day, past the end of the week', () => {
    assert.deepEqual(plannedTemplate(templates, new Map([[thu, 'legs']]), none, wednesday), {
      template: legs,
      daysAway: 1,
    });
    assert.deepEqual(plannedTemplate(templates, new Map([[sun, 'push']]), none, wednesday), {
      template: push,
      daysAway: 4,
    });
  });

  it("moves on once today's template is done", () => {
    const schedule = new Map([
      [wed, 'pull'],
      [fri, 'legs'],
    ]);
    const doneToday = new Map([['pull', wednesday - 3_600_000]]);
    assert.deepEqual(plannedTemplate(templates, schedule, doneToday, wednesday), { template: legs, daysAway: 2 });
  });

  it('still counts today as due when it was last done on an earlier day', () => {
    const schedule = new Map([[wed, 'pull']]);
    const lastWeek = new Map([['pull', wednesday - 7 * day]]);
    assert.deepEqual(plannedTemplate(templates, schedule, lastWeek, wednesday), { template: pull, daysAway: 0 });
  });

  it('comes round to next week when the only planned day is done', () => {
    const schedule = new Map([[wed, 'pull']]);
    assert.deepEqual(plannedTemplate(templates, schedule, new Map([['pull', wednesday]]), wednesday), {
      template: pull,
      daysAway: 7,
    });
  });

  it('skips days whose template was deleted', () => {
    const schedule = new Map([
      [wed, 'gone'],
      [fri, 'legs'],
    ]);
    assert.deepEqual(plannedTemplate(templates, schedule, none, wednesday), { template: legs, daysAway: 2 });
    assert.equal(plannedTemplate(templates, new Map([[wed, 'gone']]), none, wednesday), null);
  });
});
