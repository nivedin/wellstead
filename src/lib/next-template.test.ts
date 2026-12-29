/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { activeTemplates, nextInTurn, nextLine, nextPlanned, plannedTemplate } from './next-template';

const day = 86_400_000;
const now = 100 * day;
const old = 0;
const t = (id: string, created_at = old) => ({ id, created_at });

describe('activeTemplates', () => {
  it('keeps templates done or created in the last four weeks', () => {
    const templates = [t('abandoned'), t('push'), t('legs', now - 5 * day)];
    const lastDone = new Map([
      ['abandoned', now - 60 * day],
      ['push', now - 1 * day],
    ]);
    assert.deepEqual(
      activeTemplates(templates, lastDone, now).map((x) => x.id),
      ['push', 'legs'],
    );
  });
});

describe('nextInTurn', () => {
  const [push, pull, legs] = [t('push'), t('pull'), t('legs')];

  it('goes round: after the last one comes the longest undone', () => {
    const lastDone = new Map([
      ['push', now - 3 * day],
      ['pull', now - 2 * day],
      ['legs', now - 1 * day],
    ]);
    assert.equal(nextInTurn([legs, pull, push], lastDone), push);
    assert.equal(nextInTurn([legs, pull, push], lastDone.set('push', now)), pull);
  });

  it('takes one never done before any that was, in the order they stand', () => {
    assert.equal(nextInTurn([push, pull, legs], new Map([['push', now]])), pull);
    assert.equal(nextInTurn([push, pull, legs], new Map()), push);
  });

  it('has nothing without templates, and leaves them in their order', () => {
    assert.equal(nextInTurn([], new Map()), undefined);
    const templates = [push, pull];
    nextInTurn(templates, new Map([['push', now]]));
    assert.deepEqual(templates, [push, pull]);
  });
});

describe('nextLine', () => {
  // Wednesday 4 November 2026.
  const wednesday = new Date(2026, 10, 4).getTime();
  const weekday = (date: number) => new Date(2026, 10, date).toLocaleDateString(undefined, { weekday: 'long' });

  it('names the next workout and its day', () => {
    assert.equal(nextLine('Push A', 1, wednesday), 'Tomorrow · Push A');
    assert.equal(nextLine('Push A', 0, wednesday), 'Today · Push A');
  });

  it('says when tomorrow is for rest', () => {
    assert.equal(nextLine('Push A', 3, wednesday), `Rest tomorrow · Push A on ${weekday(7)}`);
    assert.equal(nextLine('Push A', 7, wednesday), `Rest tomorrow · Push A on ${weekday(11)}`);
  });

  it('promises no day for a recommendation', () => {
    assert.equal(nextLine('Push A', undefined, wednesday), 'Up Next · Push A');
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

describe('nextPlanned', () => {
  // Wednesday 16 December 2026.
  const wednesday = new Date(2026, 11, 16).getTime();
  const schedule = new Map([
    [3, 'pull'],
    [5, 'legs'],
    [0, 'push'],
  ]);

  it('gives the planned days after today, nearest first', () => {
    assert.deepEqual(nextPlanned(schedule, wednesday, 2), [
      { day: new Date(2026, 11, 18).getTime(), templateId: 'legs' },
      { day: new Date(2026, 11, 20).getTime(), templateId: 'push' },
    ]);
  });

  it("reaches next week's same weekday, and no further", () => {
    assert.deepEqual(
      nextPlanned(new Map([[3, 'pull']]), wednesday, 2),
      [{ day: new Date(2026, 11, 23).getTime(), templateId: 'pull' }],
    );
    assert.deepEqual(nextPlanned(new Map(), wednesday, 2), []);
  });
});
