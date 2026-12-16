import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  exerciseMuscles,
  facingOf,
  facingWorked,
  muscleProgress,
  rangePlace,
  roundSets,
  workedMuscles,
} from './muscle-progress';
import type { LoggedExercise } from './recommend';

const HOUR = 3_600_000;
const now = 1_800_000_000_000;

const logged = (name: string, muscle: LoggedExercise['muscle'], sets: number, hoursAgo: number): LoggedExercise => ({
  exercise_id: name,
  at: now - hoursAgo * HOUR,
  name,
  muscle,
  sets,
  hard_sets: 0,
});

const find = (log: LoggedExercise[], muscle: string) => {
  const row = muscleProgress(log, 'muscle', now).find((p) => p.muscle === muscle);
  assert.ok(row);
  return row;
};

describe('muscleProgress', () => {
  it('lists every muscle, even with nothing logged', () => {
    const progress = muscleProgress([], 'muscle', now);
    assert.equal(progress.length, 12);
    assert.ok(progress.every((p) => p.sets === 0 && p.done === 0 && p.rested));
  });

  it('measures the week against the goal', () => {
    const log = [logged('Pec Fly', 'chest', 6, 72)];
    assert.equal(find(log, 'chest').done, 0.5);
    assert.equal(muscleProgress(log, 'strength', now)[0].target, 8);
  });

  it('counts a helper at half', () => {
    assert.equal(find([logged('Bench Press', 'chest', 4, 72)], 'triceps').sets, 2);
  });

  it('leaves out work more than a week old', () => {
    assert.equal(find([logged('Pec Fly', 'chest', 6, 8 * 24)], 'chest').sets, 0);
  });

  it('goes past 100% when the target is beaten', () => {
    assert.equal(find([logged('Pec Fly', 'chest', 18, 72)], 'chest').done, 1.5);
  });

  it('says a muscle trained today has not rested', () => {
    const chest = find([logged('Pec Fly', 'chest', 3, 5)], 'chest');
    assert.equal(chest.rested, false);
    assert.equal(chest.hoursRested, 5);
  });

  it('leaves out cardio and full-body work', () => {
    const log = [logged('Run', 'cardio', 5, 5), logged('Burpee', 'full_body', 5, 5)];
    assert.ok(muscleProgress(log, 'muscle', now).every((p) => p.sets === 0));
  });
});

describe('rangePlace', () => {
  it('places sets under, in or over the range, its ends in it', () => {
    assert.deepEqual(
      [9.5, 10, 14, 14.5].map((sets) => rangePlace(sets, [10, 14])),
      ['under', 'in', 'in', 'over'],
    );
  });
});

describe('workedMuscles', () => {
  it('lists what a workout trained, most first, helpers at half', () => {
    assert.deepEqual(workedMuscles([{ name: 'Bench Press', muscle: 'chest', sets: 4 }]), [
      { muscle: 'chest', sets: 4 },
      { muscle: 'triceps', sets: 2 },
      { muscle: 'shoulders', sets: 2 },
    ]);
  });

  it('adds up a muscle across exercises', () => {
    const worked = workedMuscles([
      { name: 'Bench Press', muscle: 'chest', sets: 3 },
      { name: 'Triceps Pushdown', muscle: 'triceps', sets: 3 },
    ]);
    assert.deepEqual(worked.slice(0, 2), [
      { muscle: 'triceps', sets: 4.5 },
      { muscle: 'chest', sets: 3 },
    ]);
  });

  it('leaves out work no muscle can show', () => {
    const work = [
      { name: 'Run', muscle: 'cardio', sets: 1 },
      { name: 'Burpee', muscle: 'full_body', sets: 3 },
    ] as const;
    assert.deepEqual(workedMuscles([...work]), []);
  });

  it('leaves out an exercise with no working sets yet', () => {
    assert.deepEqual(workedMuscles([{ name: 'Leg Curl', muscle: 'hamstrings', sets: 0 }]), []);
  });
});

describe('facingWorked', () => {
  it('faces front unless the back did more', () => {
    assert.equal(facingWorked([]), 0);
    assert.equal(facingWorked([{ muscle: 'chest', sets: 4 }]), 0);
    assert.equal(facingWorked([{ muscle: 'back', sets: 4 }]), Math.PI);
    assert.equal(
      facingWorked([
        { muscle: 'quads', sets: 3 },
        { muscle: 'hamstrings', sets: 2 },
        { muscle: 'glutes', sets: 2 },
      ]),
      Math.PI,
    );
  });

  it('agrees with the side each muscle is on', () => {
    assert.equal(facingOf('biceps'), 0);
    assert.equal(facingOf('calves'), Math.PI);
  });
});

describe('roundSets', () => {
  it('keeps a half and drops a float\'s noise', () => {
    assert.equal(roundSets(4.5), '4.5');
    assert.equal(roundSets(0.1 + 0.2), '0.3');
    assert.equal(roundSets(3), '3');
  });
});

describe('exerciseMuscles', () => {
  it('gives the muscle a whole set and its helpers half', () => {
    assert.deepEqual(exerciseMuscles('Barbell Row', 'back'), [
      { muscle: 'back', sets: 1 },
      { muscle: 'biceps', sets: 0.5 },
    ]);
    assert.deepEqual(exerciseMuscles('Leg Curl', 'hamstrings'), [{ muscle: 'hamstrings', sets: 1 }]);
    assert.deepEqual(exerciseMuscles('Run', 'cardio'), []);
  });
});
