/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { waterReminderTimes } from './reminder-times';

const today = (hour: number, minute = 0) => new Date(2026, 10, 5, hour, minute).getTime();
const tomorrow = (hour: number) => new Date(2026, 10, 6, hour).getTime();

describe('waterReminderTimes', () => {
  it('reminds every two daytime hours from the last drink, through tomorrow', () => {
    assert.deepEqual(waterReminderTimes(today(10), today(10), false), [
      today(12),
      today(14),
      today(16),
      today(18),
      today(20),
      // 20:00 to 21:00 counts one hour; the other starts at 9:00.
      tomorrow(10),
      tomorrow(12),
      tomorrow(14),
      tomorrow(16),
      tomorrow(18),
      tomorrow(20),
    ]);
  });

  it('skips times already past', () => {
    assert.deepEqual(waterReminderTimes(today(10), today(15, 30), false).slice(0, 3), [
      today(16),
      today(18),
      today(20),
    ]);
  });

  it('counts a night-time drink from 9:00', () => {
    assert.equal(waterReminderTimes(today(7), today(7), false)[0], today(11));
    assert.equal(waterReminderTimes(today(22), today(22), false)[0], tomorrow(11));
  });

  it('waits for tomorrow once the goal is met', () => {
    assert.deepEqual(waterReminderTimes(today(15), today(15), true), [
      tomorrow(11),
      tomorrow(13),
      tomorrow(15),
      tomorrow(17),
      tomorrow(19),
      tomorrow(21),
    ]);
  });

  it('stays quiet until the first drink', () => {
    assert.deepEqual(waterReminderTimes(null, today(10), false), []);
  });
});
