/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { exerciseLibrary } from '@/db/exercise-library';
import { trainingGoals } from '@/db/enums';

import { daysFor, exercisesFor, firstToday, kindFor, kindsWith, planFor, trainsOf, weekFor, weekOf, type Gear, type Kind, type Years } from './plan';
import { dialAt, headAt, onEdge, restAt, SHOWN, snapped, tallFor } from './plinth';
import { after, before, stepsFor, type Step } from './steps';

describe('the first plan', () => {
  const all = { goal: 'muscle', years: 'some', gear: 'gym' } as const;

  it('is the whole body on three days, halves on four, and a split on more', () => {
    const names = (days: number[], gear: Gear = 'gym') => planFor({ ...all, gear, days }, 1).templates.map((t) => t.name);
    assert.deepEqual(names([0, 2, 4]), ['Full Body']);
    assert.deepEqual(names([0, 1, 3, 4]), ['Upper Body', 'Lower Body']);
    assert.deepEqual(names([0, 1, 2, 4, 5]), ['Push Day', 'Pull Day', 'Leg Day']);
    // With nothing to pull on there's no day for pulling.
    assert.deepEqual(names([0, 1, 2, 4, 5], 'none'), ['Upper Body', 'Lower Body']);
  });

  it('starts on the first of their days from today, and takes the workouts in turn', () => {
    // A Thursday, for someone who trains on Monday, Tuesday, Friday and Saturday.
    const { schedule } = planFor({ ...all, days: [0, 1, 4, 5] }, 4);
    assert.deepEqual(schedule, [
      { weekday: 5, template: 0 },
      { weekday: 6, template: 1 },
      { weekday: 1, template: 0 },
      { weekday: 2, template: 1 },
    ]);
    // Today itself, when it's one of them, and Sunday last but one from a Saturday.
    assert.deepEqual(planFor({ ...all, days: [5, 6] }, 6).schedule.map((s) => s.weekday), [6, 0]);
  });

  it('says what each day of the week is, from Monday', () => {
    const week = (days: number[], today: number) => weekOf(planFor({ ...all, days }, today)).map((on) => on?.name ?? 'Rest');
    assert.deepEqual(week([0, 1, 2, 4, 5], 1), ['Push Day', 'Pull Day', 'Leg Day', 'Rest', 'Push Day', 'Pull Day', 'Rest']);
    // From a Thursday the first of them is Friday's.
    assert.deepEqual(week([0, 1, 2, 4, 5], 4), ['Leg Day', 'Push Day', 'Pull Day', 'Rest', 'Push Day', 'Pull Day', 'Rest']);
    assert.deepEqual(week([6], 3), ['Rest', 'Rest', 'Rest', 'Rest', 'Rest', 'Rest', 'Full Body']);
  });

  it('never has the same workout two days running, when the week can be had without', () => {
    for (let set = 1; set < 128; set++) {
      const days = [0, 1, 2, 3, 4, 5, 6].filter((day) => set & (1 << day));
      for (const gear of ['gym', 'none'] as Gear[]) {
        for (let today = 0; today < 7; today++) {
          const plan = planFor({ ...all, gear, days }, today);
          const week = weekOf(plan).map((on) => on?.name);
          assert.equal(plan.schedule[0].template, 0);
          assert.equal(new Set(week.filter(Boolean)).size, plan.templates.length);
          if (plan.templates.length === 1) continue;
          const twice = week.filter((name, i) => name && name === week[(i + 1) % 7]).length;
          // Two workouts can't take seven days in turn.
          assert.equal(twice, days.length === 7 && plan.templates.length === 2 ? 1 : 0, `${gear} ${days} from ${today}: ${week}`);
        }
      }
    }
  });

  it('is the week they chose, with only the workouts that are in it', () => {
    const week: (Kind | null)[] = ['Leg Day', null, 'Push Day', null, 'Push Day', null, null];
    const plan = planFor({ ...all, days: [0, 2, 4], week }, 3);
    assert.deepEqual(plan.templates.map((t) => t.name), ['Push Day', 'Leg Day']);
    assert.deepEqual(weekOf(plan).map((on) => on?.name ?? null), week);
    // From a Wednesday on, which has one.
    assert.deepEqual(plan.schedule.map((s) => s.weekday), [3, 5, 1]);
    assert.equal(firstToday(plan).name, 'Push Day');
    // A day they've turned off since is rest, and one that has none of its own is as the split has it.
    assert.deepEqual(weekFor({ gear: 'gym', days: [2, 5], week }, 3), [null, null, 'Push Day', null, null, 'Full Body', null]);
  });

  it('has halves of the body in place of what there’s no equipment for', () => {
    const week: (Kind | null)[] = ['Push Day', 'Pull Day', 'Leg Day', null, 'Full Body', null, null];
    const names = weekOf(planFor({ ...all, gear: 'none', days: [0, 1, 2, 4], week }, 1)).map((on) => on?.name ?? null);
    assert.deepEqual(names, ['Upper Body', 'Upper Body', 'Lower Body', null, 'Full Body', null, null]);
    assert.deepEqual(kindsWith('none'), ['Full Body', 'Upper Body', 'Lower Body']);
    assert.equal(kindsWith(null).length, 6);
  });

  it('gives a day that’s added the workout that’s furthest from it, or that has lost its own', () => {
    const suits = (day: number, week: (Kind | null)[], off: number[] = [], gear: Gear = 'gym') =>
      kindFor({ gear, days: [0, 1, 2, 3, 4, 5, 6].filter((other) => week[other] && !off.includes(other)), week }, day);
    const split: (Kind | null)[] = ['Push Day', 'Pull Day', 'Leg Day', null, 'Push Day', 'Pull Day', null];
    assert.equal(suits(3, split), 'Pull Day');
    assert.equal(suits(6, split), 'Leg Day');
    assert.equal(suits(5, ['Upper Body', 'Lower Body', null, 'Upper Body', 'Lower Body', null, null]), 'Upper Body');
    assert.equal(suits(5, ['Full Body', null, null, null, null, null, null]), 'Full Body');
    // Wednesday turned off and Thursday on is legs a day later.
    assert.equal(suits(3, split, [2]), 'Leg Day');
    assert.equal(suits(3, split, [2], 'none'), 'Lower Body');
  });

  it('only has exercises the library has, five a day, none twice', () => {
    const library = new Set(exerciseLibrary.map((e) => e.name));
    for (const years of [null, 'new', 'some', 'long'] as (Years | null)[]) {
      for (const gear of [null, 'gym', 'dumbbells', 'none'] as (Gear | null)[]) {
        const week = kindsWith(gear);
        for (const plan of [{ days: [0] }, { days: [0, 1, 2, 3] }, { days: [0, 1, 2, 3, 4] }, { days: week.map((_, i) => i), week }]) {
          for (const { name, exercises } of planFor({ goal: null, years, gear, ...plan }, 0).templates) {
            const names = exercises.map((e) => e.name);
            assert.equal(new Set(names).size, 5, `${gear} ${name}`);
            for (const e of names) assert.ok(library.has(e), e);
          }
        }
      }
    }
  });

  it('asks for equipment they have', () => {
    const kit = new Map(exerciseLibrary.map((e) => [e.name, e.equipment]));
    const used = (gear: Gear) =>
      new Set([[0], [0, 1, 2, 3], [0, 1, 2, 3, 4]].flatMap((days) => planFor({ ...all, gear, days }, 0).templates.flatMap((t) => t.exercises.map((e) => kit.get(e.name)))));
    assert.deepEqual([...used('none')], ['bodyweight']);
    assert.deepEqual([...used('dumbbells')].sort(), ['bodyweight', 'dumbbell']);
  });

  it('is fewer sets for someone new, heavier for strength, and holds are held', () => {
    const first = (plan: Partial<Parameters<typeof planFor>[0]>) => planFor({ ...all, days: [0], ...plan }, 1).templates[0].exercises;
    assert.ok(first({ years: 'new' }).every((e) => e.sets === 2));
    assert.ok(first({ years: 'long' }).every((e) => e.sets === 3));
    assert.deepEqual(first({ goal: 'strength' }).map((e) => e.reps), [5, 5, 5, 5, 5]);
    assert.deepEqual(first({ goal: 'lean' }).map((e) => e.reps), [10, 10, 10, 10, 10]);
    const plank = first({ gear: 'none' }).find((e) => e.name === 'Plank')!;
    assert.deepEqual([plank.reps, plank.seconds], [null, 30]);
  });

  it('knows how many exercises there are for each', () => {
    assert.equal(exercisesFor.gym, exerciseLibrary.length);
    assert.ok(exercisesFor.none > 30 && exercisesFor.dumbbells > exercisesFor.none && exercisesFor.gym > exercisesFor.dumbbells);
  });

  it('says what a workout is for, the most first', () => {
    const [push, pull, legs] = planFor({ ...all, days: [0, 1, 2, 4, 5] }, 1).templates.map(trainsOf);
    assert.ok(push?.startsWith('Chest') || push?.startsWith('Shoulders'), push);
    assert.ok(pull && !pull.includes('Chest'), pull);
    assert.ok(legs && legs.split(', ').length <= 4, legs);
  });

  it('gives a day for each way of training when none was said', () => {
    const usual = [null, 'new', 'some', 'long'].map((years) => daysFor({ days: null, years: years as Years | null }).length);
    assert.deepEqual(usual, [3, 3, 4, 5]);
    assert.deepEqual(daysFor({ days: [6], years: 'long' }), [6]);
  });
});

describe('the pages', () => {
  const everything = { healthy: true, weighed: true, saved: false, sells: true, bought: false, named: false };
  const through = (known: typeof everything) => {
    const pages: Step[] = ['welcome'];
    while (pages.at(-1) !== 'today') pages.push(after(pages.at(-1)!, known));
    return pages;
  };

  it('are all come to, in order, there and back', () => {
    const pages = through(everything);
    assert.deepEqual(pages, ['welcome', 'goal', 'years', 'gear', 'days', 'health', 'weight', 'height', 'protein', 'daily', 'tells', 'color', 'save', 'plus', 'name', 'today']);
    assert.deepEqual(stepsFor(everything), pages);
    for (let i = 1; i < pages.length; i++) assert.equal(before(pages[i], everything), pages[i - 1]);
    assert.equal(before('welcome', everything), 'welcome');
    assert.equal(after('today', everything), 'today');
  });

  it('leave out what needs a weight when it was skipped, both ways', () => {
    const known = { ...everything, weighed: false };
    assert.equal(after('weight', known), 'daily');
    assert.equal(before('daily', known), 'weight');
  });

  it('leave out the name an account gave, saving when it’s done, and Health where there is none', () => {
    const known = { healthy: false, named: true, weighed: true, saved: true, sells: false, bought: false };
    assert.equal(after('color', known), 'today');
    assert.equal(after('days', known), 'weight');
    assert.equal(before('weight', known), 'days');
  });

  it('go on from the two only an account leads to', () => {
    assert.equal(after('signin', everything), 'goal');
    assert.equal(before('signin', everything), 'welcome');
    assert.equal(after('back', everything), 'plus');
  });

  it('offer Plus where it’s sold, and once it’s bought say what that gave instead', () => {
    assert.equal(after('save', { ...everything, sells: false }), 'name');
    const bought = { ...everything, saved: true, sells: false, bought: true };
    assert.equal(after('plus', bought), 'yours');
    assert.equal(after('yours', bought), 'name');
    assert.equal(before('name', bought), 'yours');
    assert.equal(after('yours', { ...bought, named: true }), 'today');
  });
});

describe('the plinth', () => {
  const kilos = { major: 1, degrees: 25, ticks: 5, size: 19, least: 30, most: 250 };

  it('has its edge where the picture has it', () => {
    // The front of its top edge, a quarter round, and a numeral's place, as the page it was drawn for has them.
    const near = (at: { x: number; y: number }, x: number, y: number) =>
      assert.ok(Math.hypot(at.x - x, at.y - y) < 1e-6, `${at.x} ${at.y}`);
    near(onEdge(0, 0), 195, 642.8041907792787);
    near(onEdge(Math.PI / 2, 0), 290.0702524822143, 620);
    near(onEdge(0.4, -0.104), 234.95261535277632, 663.7400535123021);
  });

  it('has the answer under the mark, and nothing past its ends', () => {
    const { numerals, ticks } = dialAt(75, kilos);
    const middle = numerals.find((n) => n.value === 75)!;
    assert.ok(Math.abs(middle.x - 195) < 1e-6);
    assert.equal(middle.light, 1);
    assert.deepEqual(numerals.map((n) => n.value), [73, 74, 75, 76, 77]);
    assert.ok(ticks.length >= 21);
    assert.deepEqual(dialAt(30, kilos).numerals.map((n) => n.value), [30, 31, 32]);
  });

  it('grows with them, from the feet', () => {
    assert.equal(tallFor(178), 1);
    assert.ok(headAt(200, 1) < headAt(178, 1));
    assert.ok(headAt(178, 0.86) > headAt(178, 1));
    assert.ok(headAt(178, 1) < SHOWN.feet);
  });

  it('comes to rest on a step, within its ends', () => {
    assert.equal(snapped(75.04, 0.1, kilos), 75);
    assert.equal(snapped(75.06, 0.1, kilos), 75.1);
    assert.equal(snapped(1000, 0.1, kilos), 250);
    assert.equal(restAt(75, 10, 0.1, kilos), 77.6);
    assert.equal(restAt(140, -400, 5, { least: 40, most: 300 }), 40);
  });
});

it('every goal has its words', () => {
  assert.deepEqual([...trainingGoals], ['muscle', 'strength', 'lean', 'fitness']);
});
