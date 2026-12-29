/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { exerciseLibrary } from '@/db/exercise-library';
import type { Muscle } from '@/db/types';

import { bodyMuscles, type BodyMuscle, type WorkedMuscle } from '../muscle-progress';
import { planFor } from '../onboarding/plan';
import { plannedWork } from '../today';
import type { Hero } from '../use-today';
import { litOf, nearOf, type Near } from './near';

const muscles = new Map(exerciseLibrary.map(({ name, muscle }) => [name, muscle]));
const work = (exercises: [name: string, sets: number][]) =>
  plannedWork(exercises.map(([name, sets]) => ({ name, muscle: muscles.get(name) as Muscle, sets })));
const of = (muscle: BodyMuscle, sets = 1): WorkedMuscle => ({ muscle, sets });

describe('nearOf', () => {
  it('shows each day of a first plan by what it is for, whatever there is to train with', () => {
    const shown: Record<string, Near[]> = {
      'Push Day': ['chest'],
      'Pull Day': ['back'],
      'Leg Day': ['legs'],
      'Lower Body': ['legs'],
      'Upper Body': ['back', 'arm', 'chest'],
      'Full Body': ['whole'],
    };
    for (const gear of ['gym', 'dumbbells', 'none'] as const)
      for (const years of ['new', 'some', 'long'] as const)
        for (const days of [[0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 4, 5]])
          for (const { name, exercises } of planFor({ goal: null, years, gear, days }, 1).templates) {
            const near = nearOf(work(exercises.map((e) => [e.name, e.sets])));
            assert.ok(shown[name].includes(near), `${name}, ${gear}, ${years}: ${near}`);
          }
  });

  it('shows the arm for the shoulders and the arms, though a press or two is for the chest', () => {
    assert.equal(nearOf(work([['Seated Overhead Press (Dumbbell)', 4], ['Lateral Raise (Dumbbell)', 4], ['Face Pull (Cable)', 4]])), 'arm');
    assert.equal(nearOf(work([['Seated Overhead Press (Dumbbell)', 4], ['Lateral Raise (Dumbbell)', 8], ['Incline Bench Press (Barbell)', 3]])), 'arm');
    assert.equal(nearOf(work([['Bicep Curl (Dumbbell)', 6], ['Triceps Pushdown (Cable)', 4], ['Close-Grip Bench Press (Barbell)', 3]])), 'arm');
  });

  it('shows the chest or the back with the arms that go with them', () => {
    assert.equal(nearOf(work([['Bench Press (Barbell)', 4], ['Triceps Pushdown (Cable)', 4], ['Overhead Triceps Extension (Dumbbell)', 3]])), 'chest');
    assert.equal(nearOf(work([['Lat Pulldown (Cable)', 4], ['Bicep Curl (Dumbbell)', 4], ['Hammer Curl (Dumbbell)', 3]])), 'back');
  });

  it('shows the whole body for a workout of one lift each, however few of them are for the legs', () => {
    const lifts = ['Squat (Barbell)', 'Bench Press (Barbell)', 'Bent-Over Row (Barbell)', 'Overhead Press (Barbell)', 'Bicep Curl (Dumbbell)'];
    for (const count of [3, 4, 5]) assert.equal(nearOf(work(lifts.slice(0, count).map((name) => [name, 3]))), 'whole');
    // A deadlift or a few calf raises at the end of a day don't make it one.
    assert.equal(nearOf(work([['Deadlift (Barbell)', 3], ['Bent-Over Row (Barbell)', 3], ['Lat Pulldown (Cable)', 3], ['Bicep Curl (Dumbbell)', 3]])), 'back');
    assert.equal(nearOf(work([['Bent-Over Row (Barbell)', 4], ['Lat Pulldown (Cable)', 3], ['Romanian Deadlift (Barbell)', 3], ['Bicep Curl (Dumbbell)', 3]])), 'back');
    assert.equal(nearOf(work([['Bench Press (Barbell)', 4], ['Incline Bench Press (Dumbbell)', 3], ['Lateral Raise (Dumbbell)', 3], ['Calf Raise', 3]])), 'chest');
  });

  it('has a picture for every muscle on its own', () => {
    const own: Record<BodyMuscle, Near> = {
      chest: 'chest', back: 'back', shoulders: 'arm', biceps: 'arm', triceps: 'arm', forearms: 'arm', abs: 'core',
      quads: 'legs', adductors: 'legs', hamstrings: 'legsback', glutes: 'legsback', calves: 'calves',
    };
    for (const muscle of bodyMuscles) assert.equal(nearOf([of(muscle)]), own[muscle]);
  });

  it('turns the whole body when most of the work is behind', () => {
    assert.equal(nearOf(work([['Deadlift (Barbell)', 5]])), 'wholeback');
    assert.equal(nearOf([]), 'whole');
  });
});

const push = work([['Bench Press (Barbell)', 4], ['Seated Overhead Press (Dumbbell)', 4]]);
const about = { name: 'Push Day', worked: push, exercises: [] };
const glow = (hero: Partial<Hero>, muscle: BodyMuscle) => litOf({ ...about, ...hero } as Hero).glow[bodyMuscles.indexOf(muscle)];

describe('litOf', () => {
  it('has each muscle come up as its own sets are done', () => {
    const at = (done: WorkedMuscle[], muscle: BodyMuscle) => glow({ state: 'progress', share: 0.5, done } as Partial<Hero>, muscle);
    const [none, bench, all] = [[], work([['Bench Press (Barbell)', 4]]), push];
    assert.ok(at(none, 'chest') < glow({ state: 'ready' }, 'chest') / 2);
    assert.ok(at(bench, 'chest') > glow({ state: 'ready' }, 'chest'));
    assert.ok(at(bench, 'shoulders') > at(none, 'shoulders') && at(bench, 'shoulders') < at(all, 'shoulders'));
    assert.equal(at(bench, 'quads'), 0);
  });

  it('is brightest once the workout is finished, and faint and cold on a rest day', () => {
    const [ready, done, rest] = [glow({ state: 'ready' }, 'chest'), glow({ state: 'done' }, 'chest'), glow({ state: 'rest' }, 'chest')];
    assert.ok(done > ready && ready > rest && rest > 0);
    assert.equal(litOf({ ...about, state: 'rest' } as Hero).air, 'cold');
  });

  it('lights all of the body for work that names no muscle, and none of it for cardio', () => {
    const lit = (muscle: Muscle) => litOf({ state: 'ready', name: '', worked: [], exercises: [{ muscle }] } as Hero);
    assert.ok(lit('full_body').glow.every((v) => v > 0.5));
    assert.ok(lit('cardio').glow.every((v) => v === 0));
    const running = litOf({ state: 'progress', worked: [], done: [], share: 1, exercises: [{ muscle: 'full_body' }] } as unknown as Hero);
    assert.ok(running.glow.every((v) => v > 0.6));
  });
});
