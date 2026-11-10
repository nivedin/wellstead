/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { stepsByDay } from './steps-days';

describe('stepsByDay', () => {
  const day = (date: number) => new Date(2026, 10, date).getTime();

  it('gives every day a total, with 0 where there is no bucket', () => {
    const buckets = [
      { startTime: '2026-11-08T00:00', total: 4200 },
      { startTime: '2026-11-10T00:00:00', total: 6420 },
    ];
    assert.deepEqual(stepsByDay(buckets, day(7), 4), [
      { day: day(7), value: 0 },
      { day: day(8), value: 4200 },
      { day: day(9), value: 0 },
      { day: day(10), value: 6420 },
    ]);
  });

  it('leaves out buckets outside the days asked for', () => {
    const buckets = [
      { startTime: '2026-11-06T00:00', total: 100 },
      { startTime: '2026-11-09T00:00', total: 900 },
    ];
    assert.deepEqual(stepsByDay(buckets, day(9), 1), [{ day: day(9), value: 900 }]);
  });

  it('has a week of zeros with nothing read', () => {
    assert.deepEqual(
      stepsByDay([], day(4), 7).map((d) => d.value),
      [0, 0, 0, 0, 0, 0, 0],
    );
  });
});
