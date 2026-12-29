/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, startOfDay } from './days';
import { facingWorked } from './muscle-progress';
import type { PastSet } from './progression';
import {
  allDone,
  choiceSetting,
  doneTotal,
  firstNames,
  greetingFor,
  lastSets,
  planEquipment,
  plannedWork,
  planTarget,
  readyLabel,
  recoveringNote,
  recoveringWork,
  setProgress,
  sinceLastTime,
  targetGain,
  templateMuscles,
  todayChoice,
  todayState,
  weekCount,
  weekDays,
  workoutSize,
} from './today';

// Thursday 17 December 2026.
const thursday = startOfDay(new Date(2026, 11, 17, 18).getTime());
const [sun, mon, tue, wed, thu, fri, sat] = [0, 1, 2, 3, 4, 5, 6];

describe('greetingFor', () => {
  it('says the whole name where it fits, and its first word where it doesn’t', () => {
    assert.deepEqual(greetingFor('Good morning', 'Sam'), { hello: 'Good morning,', name: 'Sam' });
    assert.deepEqual(greetingFor('Good morning', ' Sam  Lee '), { hello: 'Good morning,', name: 'Sam Lee' });
    assert.deepEqual(greetingFor('Good afternoon', 'Maximiliana Konstantinopoulou'), { hello: 'Good afternoon,', name: 'Maximiliana' });
    assert.deepEqual(greetingFor('Good evening', ''), { hello: 'Good evening', name: '' });
    assert.deepEqual(greetingFor('Good evening', '  '), { hello: 'Good evening', name: '' });
  });
});

describe('todayChoice', () => {
  const morning = thursday + 9 * 3_600_000;
  const pull = choiceSetting('pull', morning);

  it('holds for the rest of the day it was made', () => {
    assert.deepEqual(todayChoice(pull, thursday, null), { at: morning, template: 'pull' });
    // A workout finished before it doesn't count.
    assert.deepEqual(todayChoice(pull, thursday, morning - 3_600_000), { at: morning, template: 'pull' });
    assert.equal(todayChoice(pull, addDays(thursday, 1), null), null);
  });

  it('lapses once a workout begun after it is finished', () => {
    assert.equal(todayChoice(pull, thursday, morning + 60_000), null);
  });

  it('can be an empty workout', () => {
    assert.deepEqual(todayChoice(choiceSetting(null, morning), thursday, null), { at: morning, template: null });
  });

  it('reads nothing from an empty or broken setting', () => {
    for (const setting of ['', 'null', '[1]', '{"at":"9"}', `{"at":${morning},"template":4}`]) {
      assert.equal(todayChoice(setting, thursday, null), null, setting);
    }
  });
});

describe('todayState', () => {
  const at = (days: number) => addDays(thursday, days) + 9 * 3_600_000;
  const state = (over: Partial<Parameters<typeof todayState>[0]>) =>
    todayState({ active: false, last: at(-1), today: thursday, restDay: false, ...over });

  it('shows a running workout over everything', () => {
    assert.equal(state({ active: true, last: at(0), restDay: true }), 'progress');
  });

  it('welcomes a first workout before anything is logged', () => {
    assert.equal(state({ last: null }), 'first');
    assert.equal(state({ last: null, restDay: true }), 'first');
  });

  it('is done once a workout has finished today', () => {
    assert.equal(state({ last: at(0) }), 'done');
    assert.equal(state({ last: at(0), restDay: true }), 'done');
  });

  it('welcomes you back after more than a week, even on a rest day', () => {
    assert.equal(state({ last: at(-7) }), 'ready');
    assert.equal(state({ last: at(-8) }), 'back');
    assert.equal(state({ last: at(-30), restDay: true }), 'back');
  });

  it('rests on the plan’s rest days, and is ready otherwise', () => {
    assert.equal(state({ restDay: true }), 'rest');
    assert.equal(state({}), 'ready');
  });
});

describe('weekDays', () => {
  it('without a plan, marks the days trained and today, and nothing else', () => {
    assert.deepEqual(weekDays(thursday, [0, 2], new Set()), [
      'done',
      'none',
      'done',
      'today',
      'none',
      'none',
      'none',
    ]);
  });

  it('with a plan, rests on its other days and leaves a missed day unmarked', () => {
    // Plan: Monday, Tuesday, Thursday, Saturday. Monday trained, Tuesday missed.
    assert.deepEqual(weekDays(thursday, [0], new Set([mon, tue, thu, sat])), [
      'done',
      'none',
      'rest',
      'today',
      'restNext',
      'next',
      'restNext',
    ]);
  });

  it('marks today as a rest day when the plan has none, and as done once trained', () => {
    assert.deepEqual(weekDays(thursday, [], new Set([mon, fri]))[3], 'restToday');
    assert.deepEqual(weekDays(thursday, [3], new Set([mon, fri]))[3], 'done');
  });

  it('starts the week on Monday when today is Sunday', () => {
    const sunday = addDays(thursday, 3);
    const days = weekDays(sunday, [], new Set([sun, wed]));
    assert.equal(days[6], 'today');
    assert.equal(days[2], 'none');
    assert.equal(days[0], 'rest');
  });
});

describe('weekCount', () => {
  it('counts against the plan, says what’s planned before the first, and counts alone without a plan', () => {
    assert.equal(weekCount(2, 4), '2 of 4');
    assert.equal(weekCount(0, 4), '4 planned');
    assert.equal(weekCount(2, 0), '2 this week');
    assert.equal(weekCount(0, 0), null);
  });
});

describe('targetGain', () => {
  const set = (weight_kg: number | null, reps: number | null, tag: PastSet['tag'] = 'normal'): PastSet => ({
    weight_kg,
    reps,
    seconds: null,
    rpe: null,
    tag,
  });
  const last = [set(40, 10, 'warmup'), set(80, 8), set(80, 8), set(80, 7)];

  it('says how much weight a target adds over the heaviest working set', () => {
    assert.equal(targetGain({ weight_kg: 82.5, reps: 8, seconds: null }, last, 'kg'), '+2.5 kg');
  });

  it('says how many reps it adds over the fewest at that weight', () => {
    assert.equal(targetGain({ weight_kg: 80, reps: 8, seconds: null }, last, 'kg'), '+1 rep');
    assert.equal(targetGain({ weight_kg: 80, reps: 10, seconds: null }, last, 'kg'), '+3 reps');
  });

  it('says nothing for the same, or for easing back', () => {
    assert.equal(targetGain({ weight_kg: 80, reps: 7, seconds: null }, last, 'kg'), null);
    assert.equal(targetGain({ weight_kg: 72.5, reps: 8, seconds: null }, last, 'kg'), null);
  });

  it('compares in the unit shown', () => {
    const pounds = [set(185 * 0.45359237, 5)];
    assert.equal(targetGain({ weight_kg: 190 * 0.45359237, reps: 5, seconds: null }, pounds, 'lb'), '+5 lb');
  });

  it('counts reps on bodyweight and assisted sets, and seconds on timed ones', () => {
    assert.equal(targetGain({ weight_kg: null, reps: 11, seconds: null }, [set(null, 10)], 'kg'), '+1 rep');
    assert.equal(targetGain({ weight_kg: -20, reps: 9, seconds: null }, [set(-20, 8)], 'kg'), '+1 rep');
    const plank = [{ weight_kg: null, reps: null, seconds: 60, rpe: null, tag: 'normal' as const }];
    assert.equal(targetGain({ weight_kg: null, reps: null, seconds: 65 }, plank, 'kg'), '+5 s');
  });
});

describe('a running workout', () => {
  const sets = (...done: boolean[]) =>
    done.map((d, i) => ({ tag: i === 0 ? ('warmup' as const) : ('normal' as const), completed_at: d ? 1 : null }));
  const workout = [{ sets: sets(true, true, true) }, { sets: sets(true, true, false, false) }, { sets: sets(false, false) }];

  it('counts its sets done', () => {
    assert.deepEqual(setProgress(workout), { done: 5, total: 9 });
    assert.deepEqual(setProgress([]), { done: 0, total: 0 });
  });

  it('has an exercise done once all its sets are, and never one without any', () => {
    assert.deepEqual(workout.map(allDone), [true, false, false]);
    assert.equal(allDone({ sets: [] }), false);
  });
});

describe('the body on Today', () => {
  it('counts an exercise without sets yet as one', () => {
    const worked = plannedWork([
      { name: 'Bench Press (Barbell)', muscle: 'chest', sets: 0 },
      { name: 'Leg Extension (Machine)', muscle: 'quads', sets: 3 },
    ]);
    assert.equal(worked[0].muscle, 'quads');
    assert.equal(worked[0].sets, 3);
    assert.ok(worked.some((w) => w.muscle === 'chest' && w.sets === 1));
  });

  it('lights recovering muscles by how tired, at least faintly, and leaves out what the body can’t show', () => {
    assert.deepEqual(
      recoveringWork([
        { muscle: 'chest', tiredness: 0.1 },
        { muscle: 'cardio', tiredness: 0.9 },
        { muscle: 'quads', tiredness: 0.6 },
      ]),
      [
        { muscle: 'quads', sets: 0.6 },
        { muscle: 'chest', sets: 0.25 },
      ],
    );
  });

  it('lights only the side the most tired muscle is on, so it faces you', () => {
    const worked = recoveringWork([
      { muscle: 'biceps', tiredness: 0.8 },
      { muscle: 'back', tiredness: 0.9 },
      { muscle: 'shoulders', tiredness: 0.6 },
      { muscle: 'triceps', tiredness: 0.3 },
    ]);
    assert.deepEqual(
      worked.map((w) => w.muscle),
      ['back', 'triceps'],
    );
    assert.equal(facingWorked(worked), Math.PI);
    assert.deepEqual(recoveringWork([]), []);
  });

  it('names the two most tired', () => {
    assert.equal(
      recoveringNote([{ muscle: 'quads' }, { muscle: 'glutes' }, { muscle: 'calves' }]),
      'Quads and Glutes recovering',
    );
    assert.equal(recoveringNote([]), undefined);
  });
});

describe('workout lines', () => {
  it('sizes a workout by time once done, by sets before, and by exercises alone for a plan', () => {
    assert.equal(workoutSize(5, 16, 3300), '5 exercises · 55min');
    assert.equal(workoutSize(5, 16, null), '5 exercises · 16 sets');
    assert.equal(workoutSize(1, 0, null), '1 exercise');
    assert.equal(workoutSize(0, 0, null), undefined);
  });

  it('totals a finished workout by the weight lifted, or its minutes with none', () => {
    assert.deepEqual(doneTotal(6840, 52, 'kg'), { figures: '6,840', word: 'kg' });
    assert.deepEqual(doneTotal(1000, 52, 'lb'), { figures: '2,205', word: 'lb' });
    assert.deepEqual(doneTotal(0, 31, 'kg'), { figures: '31', word: 'min' });
    // Assisted sets take weight off: less than none isn't a total.
    assert.deepEqual(doneTotal(-40, 31, 'kg'), { figures: '31', word: 'min' });
  });

  it('names the first few exercises and counts the rest', () => {
    assert.equal(firstNames(['Squat', 'Bench Press', 'Row', 'Curl', 'Plank']), 'Squat, Bench Press, Row +2');
    assert.equal(firstNames(['Squat', 'Bench Press']), 'Squat, Bench Press');
    assert.equal(firstNames([]), '');
  });

  it('names fewer where they would be cut short', () => {
    const push = ['Bench Press', 'Incline Bench Press', 'Seated Overhead Press', 'Lateral Raise', 'Triceps Pushdown'];
    assert.equal(firstNames(push, 3, 42), 'Bench Press, Incline Bench Press +3');
    assert.equal(firstNames(push, 3, 20), 'Bench Press +4');
    assert.equal(firstNames(push, 3, 5), 'Bench Press +4');
    assert.equal(firstNames(push.slice(0, 2), 3, 20), 'Bench Press +1');
    assert.equal(firstNames(push.slice(0, 1), 3, 5), 'Bench Press');
  });
});

describe("today's plan", () => {
  const set = (weight_kg: number | null, reps: number | null, seconds: number | null = null, tag: PastSet['tag'] = 'normal') =>
    ({ weight_kg, reps, seconds, rpe: null, tag }) satisfies PastSet;

  it('gives the target as sets, reps and weight', () => {
    assert.equal(planTarget(3, { weight_kg: 130, reps: 8, seconds: null }, 'weight_reps', 'kg'), '3 × 8 · 130 kg');
    assert.equal(planTarget(3, { weight_kg: null, reps: 12, seconds: null }, 'bodyweight_reps', 'kg'), '3 × 12');
    assert.equal(planTarget(4, { weight_kg: 10, reps: 8, seconds: null }, 'bodyweight_reps', 'kg'), '4 × 8 · +10 kg');
    assert.equal(planTarget(3, { weight_kg: -20, reps: 8, seconds: null }, 'bodyweight_reps', 'kg'), '3 × 8 · −20 kg');
    assert.equal(planTarget(2, { weight_kg: null, reps: null, seconds: 90 }, 'duration', 'kg'), '2 × 1:30');
  });

  it('counts the sets alone without a target', () => {
    assert.equal(planTarget(3, null, 'weight_reps', 'kg'), '3 sets');
    assert.equal(planTarget(1, null, 'weight_reps', 'kg'), '1 set');
    assert.equal(planTarget(0, null, 'weight_reps', 'kg'), null);
  });

  it("puts last time's working sets in a line", () => {
    assert.equal(lastSets([set(60, 10, null, 'warmup'), set(130, 5), set(130, 5), set(130, 4)], 'weight_reps', 'kg'), '130 kg × 5, 5, 4');
    assert.equal(lastSets([set(130, 5), set(125, 6)], 'weight_reps', 'kg'), '130 kg × 5, 125 kg × 6');
    assert.equal(lastSets([set(null, 12), set(null, 10)], 'bodyweight_reps', 'kg'), '12, 10 reps');
    assert.equal(lastSets([set(null, 1)], 'bodyweight_reps', 'kg'), '1 rep');
    assert.equal(lastSets([set(null, 1), set(null, 1)], 'bodyweight_reps', 'kg'), '1, 1 reps');
    assert.equal(lastSets([set(null, null, 90), set(null, null, 75)], 'duration', 'kg'), '1:30, 1:15');
    assert.equal(lastSets([set(20, 10, null, 'warmup')], 'weight_reps', 'kg'), null);
  });

  it('names the equipment once each, leaving out bodyweight', () => {
    assert.equal(
      planEquipment([{ equipment: 'barbell' }, { equipment: 'cable' }, { equipment: 'barbell' }, { equipment: 'bodyweight' }]),
      'Barbell, Cable',
    );
    assert.equal(planEquipment([{ equipment: 'bodyweight' }]), undefined);
  });

  it("names a template's muscles by their sets", () => {
    const work = [
      { template_id: 'legs', muscle: 'glutes' as const, sets: 3 },
      { template_id: 'legs', muscle: 'quads' as const, sets: 4 },
      { template_id: 'legs', muscle: 'quads' as const, sets: 3 },
      { template_id: 'push', muscle: 'chest' as const, sets: 9 },
    ];
    assert.equal(templateMuscles(work, 'legs', 2), 'Quads, Glutes');
    assert.equal(templateMuscles(work, 'gone', 2), '');
  });

  it('says when a muscle is ready in hours, then by weekday', () => {
    const now = thursday + 18 * 3_600_000;
    assert.deepEqual(readyLabel(now + 9 * 3_600_000 - 60_000, now), { text: '9 h', spoken: 'in 9 hours' });
    assert.deepEqual(readyLabel(now + 30 * 60_000, now), { text: '1 h', spoken: 'in 1 hour' });
    // Saturday at 18:00.
    const saturday = new Date(addDays(thursday, 2));
    assert.deepEqual(readyLabel(now + 48 * 3_600_000, now), {
      text: saturday.toLocaleDateString(undefined, { weekday: 'short' }),
      spoken: saturday.toLocaleDateString(undefined, { weekday: 'long' }),
    });
  });
});

describe('sinceLastTime', () => {
  const done = (exercise_id: string, best: { weight_kg: number | null; reps: number | null } | null, record = false) => ({
    exercise_id,
    name: `${exercise_id} (Barbell)`,
    kind: 'weight_reps' as const,
    unit: null,
    best: best && { ...best, seconds: null },
    record,
  });
  const before = (exercise_id: string, sets: [number, number, ('normal' | 'warmup')?][]) => ({
    exercise_id,
    sets: sets.map(([weight_kg, reps, tag = 'normal']) => ({ weight_kg, reps, seconds: null, tag, completed_at: 1 })),
  });

  it('says what each exercise gained on the best set of the workout before', () => {
    const rows = sinceLastTime(
      [done('Row', { weight_kg: 62.5, reps: 10 }), done('Curl', { weight_kg: 55, reps: 11 }), done('Press', { weight_kg: 40, reps: 8 })],
      [before('Row', [[60, 10], [60, 10]]), before('Curl', [[55, 10], [55, 9]]), before('Press', [[40, 8]])],
      'kg',
    );
    assert.deepEqual(rows, [
      { exercise_id: 'Row', name: 'Row', set: '62.5 kg × 10', gain: '+2.5 kg' },
      { exercise_id: 'Curl', name: 'Curl', set: '55 kg × 11', gain: '+1 rep' },
    ]);
  });

  it('names a new best, even for an exercise the workout before left out', () => {
    assert.deepEqual(
      sinceLastTime([done('Deadlift', { weight_kg: 132.5, reps: 5 }, true)], [], 'kg').map((r) => r.gain),
      ['New Best'],
    );
  });

  it("leaves out what has nothing to go on: warm-ups only, or a first time that isn't a best", () => {
    assert.deepEqual(
      sinceLastTime(
        [done('Squat', null), done('Lunge', { weight_kg: 20, reps: 10 })],
        [before('Squat', [[100, 5]]), before('Lunge', [[40, 10, 'warmup']])],
        'kg',
      ),
      [],
    );
  });

  it('counts an exercise done twice once, by its better set', () => {
    const rows = sinceLastTime(
      [done('Bench', { weight_kg: 80, reps: 5 }), done('Bench', { weight_kg: 85, reps: 5 })],
      [before('Bench', [[80, 5]])],
      'kg',
    );
    assert.deepEqual(rows, [{ exercise_id: 'Bench', name: 'Bench', set: '85 kg × 5', gain: '+5 kg' }]);
  });
});
