import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { muscleProgress, weekDone } from './muscle-progress';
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

describe('weekDone', () => {
  it('does not let one muscle make up for another', () => {
    const progress = muscleProgress([logged('Pec Fly', 'chest', 60, 72)], 'muscle', now);
    assert.equal(weekDone(progress), 1 / 12);
  });
});
