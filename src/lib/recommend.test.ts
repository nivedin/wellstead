/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Muscle } from '@/db/types';

import { muscleStates, recommendNext, recoveryNote, type LoggedExercise, type TemplateWork } from './recommend';

const hour = 3_600_000;
const day = 24 * hour;
const now = 200 * day;
const t = (id: string) => ({ id, created_at: now - 2 * day });

const done = (at: number, name: string, muscle: Muscle, sets = 4, hard_sets = 0): LoggedExercise => ({
  at,
  name,
  muscle,
  sets,
  hard_sets,
});
const work = (template_id: string, name: string, muscle: Muscle, sets = 4): TemplateWork => ({
  template_id,
  name,
  muscle,
  sets,
});

const push = [work('push', 'Bench Press', 'chest'), work('push', 'Cable Fly', 'chest')];
const pull = [work('pull', 'Row', 'back'), work('pull', 'Pull-Up', 'back')];
const templates = [t('push'), t('pull')];

const pick = (log: LoggedExercise[], lastDone = new Map<string, number>(), goal = 'muscle' as const) =>
  recommendNext({ templates, lastDone, log, work: [...push, ...pull], goal, now });

describe('muscleStates', () => {
  it('is fully ready with no training', () => {
    assert.equal(muscleStates([], now).get('chest'), undefined);
  });

  it('recovers over the days after a session', () => {
    const readiness = (hours: number) =>
      muscleStates([done(now - hours * hour, 'Cable Fly', 'chest', 8)], now).get('chest')!.readiness;
    assert.ok(readiness(1) < 0.2);
    assert.ok(readiness(24) > readiness(1));
    assert.ok(readiness(48) > readiness(24));
    assert.ok(readiness(96) > 0.9);
  });

  it('counts sets to failure as harder to recover from', () => {
    const at = now - 24 * hour;
    const easy = muscleStates([done(at, 'Cable Fly', 'chest', 6, 0)], now).get('chest')!;
    const hard = muscleStates([done(at, 'Cable Fly', 'chest', 6, 6)], now).get('chest')!;
    assert.ok(hard.readiness < easy.readiness);
  });

  it('counts this week’s sets, with helpers at half', () => {
    const log = [
      done(now - 2 * day, 'Bench Press', 'chest', 4),
      done(now - 3 * day, 'Bench Press', 'chest', 4),
      done(now - 8 * day, 'Bench Press', 'chest', 10),
    ];
    const states = muscleStates(log, now);
    assert.equal(states.get('chest')!.weekSets, 8);
    assert.equal(states.get('triceps')!.weekSets, 4);
  });

  it('learns that someone who trains a muscle often recovers faster', () => {
    const at = now - 24 * hour;
    const once = muscleStates([done(at, 'Cable Fly', 'chest', 8)], now).get('chest')!;
    const often = muscleStates(
      [
        done(at, 'Cable Fly', 'chest', 8),
        done(at - 1.5 * day, 'Cable Fly', 'chest', 1),
        done(at - 3 * day, 'Cable Fly', 'chest', 1),
        done(at - 4.5 * day, 'Cable Fly', 'chest', 1),
        done(at - 6 * day, 'Cable Fly', 'chest', 1),
      ],
      now,
    ).get('chest')!;
    assert.ok(often.readiness > once.readiness);
  });
});

describe('recommendNext', () => {
  it('returns nothing without templates', () => {
    assert.equal(recommendNext({ templates: [], lastDone: new Map(), log: [], work: [], goal: 'muscle', now }), null);
  });

  it('follows the rotation, with no reason, when nothing has been logged', () => {
    const lastDone = new Map([
      ['push', now - 1 * day],
      ['pull', now - 3 * day],
    ]);
    assert.deepEqual(pick([], lastDone), { template: templates[1], reason: undefined });
  });

  it('picks the recovered muscle over a tired one', () => {
    const log = [done(now - 12 * hour, 'Bench Press', 'chest', 10)];
    assert.equal(pick(log)?.template.id, 'pull');
  });

  it('picks the muscle furthest behind this week', () => {
    const log = [
      done(now - 5 * day, 'Bench Press', 'chest', 12),
      done(now - 5 * day, 'Row', 'back', 3),
    ];
    assert.equal(pick(log)?.template.id, 'pull');
  });

  it('explains a pick by what is behind', () => {
    const log = [done(now - 5 * day, 'Bench Press', 'chest', 12), done(now - 5 * day, 'Row', 'back', 3)];
    assert.equal(pick(log)?.reason, 'Back 3 of 12 sets this week');
  });

  it('says what is recovered when nothing is behind', () => {
    const log = [
      done(now - 5 * day, 'Bench Press', 'chest', 12),
      done(now - 5 * day, 'Row', 'back', 12),
    ];
    assert.equal(pick(log)?.reason, 'Chest recovered');
  });

  it('asks less of a lighter goal', () => {
    const log = [done(now - 5 * day, 'Row', 'back', 5), done(now - 5 * day, 'Bench Press', 'chest', 5)];
    assert.match(pick(log)?.reason ?? '', /5 of 12 sets/);
    const fit = recommendNext({ templates, lastDone: new Map(), log, work: [...push, ...pull], goal: 'fitness', now });
    assert.match(fit?.reason ?? '', /recovered/);
  });

  it('leaves out templates untouched for over four weeks', () => {
    const stale = { id: 'old', created_at: now - 90 * day };
    const result = recommendNext({
      templates: [stale, t('push')],
      lastDone: new Map([['old', now - 60 * day]]),
      log: [],
      work: [work('old', 'Row', 'back'), ...push],
      goal: 'muscle',
      now,
    });
    assert.equal(result?.template.id, 'push');
  });
});

describe('recoveryNote', () => {
  it('warns when a planned workout hits a tired muscle', () => {
    const log = [done(now - 12 * hour, 'Bench Press', 'chest', 10)];
    assert.equal(recoveryNote('push', push, muscleStates(log, now)), 'Chest still recovering');
  });

  it('says nothing when the muscles are fresh', () => {
    assert.equal(recoveryNote('push', push, muscleStates([], now)), undefined);
  });
});
