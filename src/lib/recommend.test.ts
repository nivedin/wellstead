/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Muscle } from '@/db/types';

import {
  muscleStates,
  pickUpNext,
  recommendExercises,
  recommendNext,
  recoveryNote,
  type Candidate,
  type LoggedExercise,
  type TemplateWork,
} from './recommend';

const hour = 3_600_000;
const day = 24 * hour;
const now = 200 * day;
const t = (id: string) => ({ id, created_at: now - 2 * day });

const done = (at: number, name: string, muscle: Muscle, sets = 4, hard_sets = 0): LoggedExercise => ({
  exercise_id: name,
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
    assert.equal(pick(log)?.template?.id, 'pull');
  });

  it('picks the muscle furthest behind this week', () => {
    const log = [done(now - 5 * day, 'Bench Press', 'chest', 12), done(now - 5 * day, 'Row', 'back', 3)];
    assert.equal(pick(log)?.template?.id, 'pull');
  });

  it('explains a pick by what is behind', () => {
    const log = [done(now - 5 * day, 'Bench Press', 'chest', 12), done(now - 5 * day, 'Row', 'back', 3)];
    assert.equal(pick(log)?.reason, 'Back 3 of 12 sets this week');
  });

  it('says what is recovered when nothing is behind', () => {
    const log = [done(now - 5 * day, 'Bench Press', 'chest', 12), done(now - 5 * day, 'Row', 'back', 12)];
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
    assert.equal(result?.template?.id, 'push');
  });
});

describe('planning a workout', () => {
  // Someone who trains every other day: arms 18 hours ago, shoulders and chest before that.
  const arms = [
    done(now - 18 * hour, 'Bicep Curl', 'biceps', 4),
    done(now - 18 * hour, 'Triceps Pushdown', 'triceps', 4),
    done(now - 18 * hour, 'Reverse Curl', 'forearms', 4),
  ];
  const shoulders = [
    done(now - 3 * day, 'Shoulder Press', 'shoulders', 4),
    done(now - 3 * day, 'Lateral Raise', 'shoulders', 4),
    done(now - 3 * day, 'Incline Bench Press', 'chest', 4),
  ];
  const legs = [
    done(now - 5 * day, 'Squat', 'quads', 4),
    done(now - 5 * day, 'Leg Curl', 'hamstrings', 4),
    done(now - 5 * day, 'Leg Press', 'quads', 4),
  ];
  const log = [...arms, ...shoulders, ...legs];
  const armDay = [work('arms', 'Bicep Curl', 'biceps'), work('arms', 'Triceps Pushdown', 'triceps')];
  const only = (extra: LoggedExercise[] = []) =>
    recommendNext({
      templates: [t('arms')],
      lastDone: new Map(),
      log: [...log, ...extra],
      work: armDay,
      goal: 'muscle',
      now,
    });

  it('skips the only template when its muscles were just trained', () => {
    const next = only();
    assert.equal(next?.template, undefined);
    assert.ok(next?.plan);
    assert.ok(!next.plan.exercise_ids.includes('Bicep Curl'));
  });

  it('trains what is rested and furthest behind, from exercises you have done', () => {
    const { plan } = only()!;
    assert.deepEqual(plan!.exercise_ids.sort(), ['Leg Curl', 'Leg Press', 'Squat']);
    assert.equal(plan!.name, 'Hamstrings and Quads');
    assert.equal(only()?.reason, 'Hamstrings 4 of 12 sets this week');
  });

  it('never pairs muscles from different days', () => {
    const { plan } = only([done(now - 2 * day, 'Row', 'back', 4)])!;
    assert.ok(plan!.exercise_ids.every((id) => !['Row', 'Bicep Curl'].includes(id)));
  });

  it('puts compound lifts first', () => {
    const accessoryFirst = [
      done(now - 5 * day, 'Leg Curl', 'hamstrings'),
      done(now - 5 * day, 'Leg Extension', 'quads'),
      done(now - 5 * day, 'Squat', 'quads'),
    ];
    const next = recommendNext({
      templates: [],
      lastDone: new Map(),
      log: accessoryFirst,
      work: [],
      goal: 'muscle',
      now,
    });
    assert.equal(next?.plan?.exercise_ids[0], 'Squat');
  });

  it('matches the size of your usual workouts', () => {
    const big = Array.from({ length: 10 }, (_, i) => done(now - 5 * day, `Curl ${i}`, 'back'));
    const next = recommendNext({ templates: [], lastDone: new Map(), log: big, work: [], goal: 'muscle', now });
    assert.equal(next?.plan?.exercise_ids.length, 8);
  });

  it('shows the template once its muscles have rested', () => {
    const rested = log.map((row) => ({ ...row, at: row.at - 3 * day }));
    const next = recommendNext({
      templates: [t('arms')],
      lastDone: new Map(),
      log: rested,
      work: armDay,
      goal: 'muscle',
      now,
    });
    assert.equal(next?.template?.id, 'arms');
  });

  it('keeps to two days between direct work however often you train', () => {
    const often = Array.from({ length: 8 }, (_, i) => done(now - (30 + i * 24) * hour, 'Bicep Curl', 'biceps', 2));
    const states = muscleStates(often, now);
    assert.ok(states.get('biceps')!.readiness > 0.6);
    assert.equal(states.get('biceps')!.hoursRested, 30);
    const next = recommendNext({
      templates: [t('arms')],
      lastDone: new Map(),
      log: often,
      work: armDay.slice(0, 1),
      goal: 'muscle',
      now,
    });
    assert.equal(next?.template?.id, 'arms');
    assert.equal(next?.reason, 'Biceps still recovering');
  });

  it('falls back to a tired template when there is too little to plan from', () => {
    const next = recommendNext({
      templates: [t('arms')],
      lastDone: new Map(),
      log: arms,
      work: armDay,
      goal: 'muscle',
      now,
    });
    assert.equal(next?.template?.id, 'arms');
  });

  it('plans with no templates at all', () => {
    assert.ok(recommendNext({ templates: [], lastDone: new Map(), log, work: [], goal: 'muscle', now })?.plan);
  });

  it('still lets the schedule decide', () => {
    const next = pickUpNext({
      templates: [t('arms')],
      schedule: new Map([[new Date(now).getDay(), 'arms']]),
      lastDone: new Map(),
      log,
      work: armDay,
      goal: 'muscle',
      now,
    });
    assert.equal(next?.template?.id, 'arms');
    assert.equal(next?.plan, undefined);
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

describe('recommendExercises', () => {
  const ex = (name: string, muscle: Muscle): Candidate => ({ id: name, name, muscle });
  const library = [
    ex('Bench Press', 'chest'),
    ex('Cable Fly', 'chest'),
    ex('Squat', 'quads'),
    ex('Leg Extension', 'quads'),
    ex('Leg Press', 'quads'),
    ex('Leg Curl', 'hamstrings'),
    ex('Calf Raise', 'calves'),
    ex('Row', 'back'),
  ];
  const recommend = (workout: Candidate[], log: LoggedExercise[] = [], replacing?: Candidate) =>
    recommendExercises({ workout, replacing, log, library, goal: 'muscle', now });

  it('stays on leg day for a leg workout, the muscles it lacks first', () => {
    const ids = recommend([ex('Leg Extension', 'quads')]);
    assert.ok(!ids.includes('Leg Extension'));
    assert.ok(!ids.includes('Bench Press') && !ids.includes('Row'));
    assert.deepEqual(ids.slice(0, 2).sort(), ['Calf Raise', 'Leg Curl']);
    assert.ok(ids.includes('Leg Press'));
  });

  it('puts what you do first, most done first', () => {
    const log = [
      done(now - 10 * day, 'Hack Squat', 'quads'),
      done(now - 17 * day, 'Hack Squat', 'quads'),
      done(now - 12 * day, 'Leg Press', 'quads'),
    ];
    assert.deepEqual(recommend([ex('Leg Curl', 'hamstrings')], log).slice(0, 2), ['Hack Squat', 'Leg Press']);
  });

  it('suggests the same muscle in place of a replaced exercise, compound lifts first', () => {
    const ids = recommend([ex('Leg Curl', 'hamstrings')], [], ex('Leg Extension', 'quads'));
    assert.deepEqual(ids, ['Squat', 'Leg Press']);
  });

  it('starts an empty workout on the split furthest behind and rested', () => {
    const log = [done(now - 1 * day, 'Bench Press', 'chest', 12), done(now - 1 * day, 'Row', 'back', 12)];
    assert.equal(library.find((e) => e.id === recommend([], log)[0])?.muscle, 'quads');
  });
});
