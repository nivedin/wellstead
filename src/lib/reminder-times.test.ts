/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  formatReminderTime,
  formatTimeSpan,
  nightReminders,
  parseReminderTime,
  proteinQuestions,
  reminderSetting,
  waterReminderTimes,
  workoutReminders,
} from './reminder-times';
import type { Note } from './shown';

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

describe('reminder time', () => {
  it('reads the setting, and nothing from an empty or broken one', () => {
    assert.deepEqual(parseReminderTime('18:30'), { hour: 18, minute: 30 });
    assert.deepEqual(parseReminderTime('06:05'), { hour: 6, minute: 5 });
    for (const off of ['', 'true', '24:00', '12:60', '7']) assert.equal(parseReminderTime(off), null);
  });

  it('writes the setting it reads', () => {
    assert.equal(reminderSetting({ hour: 6, minute: 5 }), '06:05');
    assert.deepEqual(parseReminderTime(reminderSetting({ hour: 0, minute: 0 })), { hour: 0, minute: 0 });
  });

  it('shows on a 12-hour clock or a 24-hour one', () => {
    assert.equal(formatReminderTime({ hour: 18, minute: 30 }, true), '6:30 PM');
    assert.equal(formatReminderTime({ hour: 0, minute: 5 }, true), '12:05 AM');
    assert.equal(formatReminderTime({ hour: 12, minute: 0 }, true), '12:00 PM');
    assert.equal(formatReminderTime({ hour: 18, minute: 30 }, false), '18:30');
    assert.equal(formatReminderTime({ hour: 6, minute: 5 }, false), '6:05');
  });
});

describe('formatTimeSpan', () => {
  const at = (hour: number, minute: number, day = 20) => new Date(2026, 10, day, hour, minute).getTime();

  it('writes AM or PM once, after the end, within one half of the day', () => {
    assert.deepEqual(formatTimeSpan(at(19, 30), at(20, 28), true), ['7:30', '8:28 PM']);
    assert.deepEqual(formatTimeSpan(at(7, 5), at(7, 50), true), ['7:05', '7:50 AM']);
  });

  it('leaves AM and PM off when bare', () => {
    assert.deepEqual(formatTimeSpan(at(19, 44), at(19, 56), true, true), ['7:44', '7:56']);
    assert.deepEqual(formatTimeSpan(at(12, 0), at(12, 40), true, true), ['12:00', '12:40']);
  });

  it('writes both across noon or midnight', () => {
    assert.deepEqual(formatTimeSpan(at(11, 40), at(12, 35), true), ['11:40 AM', '12:35 PM']);
    assert.deepEqual(formatTimeSpan(at(23, 30), at(0, 20, 21), true), ['11:30 PM', '12:20 AM']);
  });

  it('leaves them off across noon or midnight when bare, as the date line has them', () => {
    assert.deepEqual(formatTimeSpan(at(11, 40), at(12, 5), true, true), ['11:40', '12:05']);
    assert.deepEqual(formatTimeSpan(at(23, 30), at(0, 20, 21), true, true), ['11:30', '12:20']);
  });

  it('writes both, bare or not, across 12 hours or more', () => {
    assert.deepEqual(formatTimeSpan(at(19, 0), at(19, 30, 21), true, true), ['7:00 PM', '7:30 PM']);
  });

  it('writes neither on a 24-hour clock', () => {
    assert.deepEqual(formatTimeSpan(at(19, 30), at(20, 28), false), ['19:30', '20:28']);
    assert.deepEqual(formatTimeSpan(at(11, 40), at(12, 35), false, true), ['11:40', '12:35']);
  });
});

describe('workoutReminders', () => {
  // 5 November 2026 is a Thursday.
  const thursday = new Date(2026, 10, 5).getDay();
  const plan = new Map([
    [thursday, 'Push'],
    [1, 'Legs'],
  ]);
  const evening = { hour: 18, minute: 30 };

  it('reminds every week on each planned day, and on no other', () => {
    assert.deepEqual(workoutReminders(plan, evening, today(10), false), [
      { weekday: 1, title: 'Legs' },
      { weekday: thursday, title: 'Push' },
    ]);
    assert.deepEqual(workoutReminders(new Map(), evening, today(10), false), []);
  });

  it('skips today once trained, and picks the day up again from next week', () => {
    const at = (day: number) => new Date(2026, 10, day, 18, 30).getTime();
    assert.deepEqual(workoutReminders(plan, evening, today(10), true), [
      { weekday: 1, title: 'Legs' },
      { weekday: thursday, title: 'Push', at: at(12) },
      { weekday: thursday, title: 'Push', at: at(19) },
      { weekday: thursday, title: 'Push', at: at(26) },
      { weekday: thursday, title: 'Push', at: at(33) },
    ]);
  });

  it('repeats weekly again once today\u2019s time has passed', () => {
    assert.deepEqual(workoutReminders(plan, evening, today(18, 30), true), [
      { weekday: 1, title: 'Legs' },
      { weekday: thursday, title: 'Push' },
    ]);
  });

  it('leaves other days alone when today is a rest day', () => {
    const rest = new Map([[1, 'Legs']]);
    assert.deepEqual(workoutReminders(rest, evening, today(10), true), [{ weekday: 1, title: 'Legs' }]);
  });
});

describe('nightReminders', () => {
  // Thursday 5 November 2026, 10 AM; its Sunday is the 8th.
  const now = today(10);
  const push: Note = { of: 'lifts', lifts: [{ name: 'Bench Press', load: '80 kg × 5' }], body: { of: 'stand', lit: true } };
  const counted: Note = { of: 'number', number: '4', under: 'workouts', beside: { of: 'figure', share: 1 } };
  const planned = new Map([
    [1, { name: 'Push', line: 'Bench Press, Dip +3 · 55 min', note: push }],
    [5, { name: 'Legs' }],
  ]);
  const week = { workouts: 4, note: counted };
  const evening = { hour: 21, minute: 0 };
  const review = { hour: 20, minute: 0 };
  const on = (day: number, hour: number) => new Date(2026, 10, day, hour).getTime();
  const ids = (list: ReturnType<typeof nightReminders>) => list.map((r) => r.id);

  it('names the workout the evening before each planned day, and never before a rest day', () => {
    assert.deepEqual(nightReminders({ planned, evening, review: null, now, week }), [
      { id: 'evening-1', title: 'Tomorrow: Push', body: 'Bench Press, Dip +3 · 55 min', note: push, weekday: 0 },
      { id: 'evening-5', title: 'Tomorrow: Legs', body: undefined, note: undefined, weekday: 4 },
    ]);
  });

  it('sends one on Sunday: the review, which names Monday’s workout', () => {
    const list = nightReminders({ planned, evening, review, now, week });
    assert.deepEqual(list.at(-1), {
      id: 'review',
      title: 'Your Week Is Ready',
      body: '4 workouts · Tomorrow: Push',
      note: counted,
      at: on(8, 20),
    });
    const sundays = list.filter((r) => r.at !== undefined && r.at >= on(8, 0) && r.at < on(9, 0));
    assert.equal(sundays.length, 1);
    assert.equal(list.some((r) => r.weekday === 0), false);
    // From the next Sunday the evening's own is back, should the app stay closed.
    assert.equal(list.find((r) => r.id === 'evening-1-1')?.at, on(15, 21));
  });

  it('does not add the evening’s once Sunday’s review has gone out', () => {
    const list = nightReminders({ planned, evening, review, now: on(8, 20) + 60_000, week });
    assert.equal(list.some((r) => r.id === 'review' || r.weekday === 0), false);
    assert.ok(list.every((r) => r.at === undefined || r.at > on(9, 0)));
  });

  it('has no review for a week with nothing in it', () => {
    const list = nightReminders({ planned, evening, review, now, week: { workouts: 0 } });
    assert.deepEqual(ids(list), ['evening-1', 'evening-5']);
    assert.equal(list[0].weekday, 0);
  });

  it('is only what is on', () => {
    assert.deepEqual(ids(nightReminders({ planned, evening: null, review, now, week })), ['review']);
    assert.deepEqual(nightReminders({ planned, evening: null, review: null, now, week }), []);
    const quiet = nightReminders({ planned: new Map(), evening, review, now, week: { workouts: 1 } });
    assert.deepEqual(quiet, [{ id: 'review', title: 'Your Week Is Ready', body: '1 workout', note: undefined, at: on(8, 20) }]);
  });
});

describe('proteinQuestions', () => {
  const time = { hour: 21, minute: 30 };
  const asked = (now: number, short: boolean) => proteinQuestions(time, now, short).map(({ at }) => new Date(at).getDate());

  it('asks each night for a week, from tonight', () => {
    const questions = proteinQuestions(time, today(20), true);
    assert.equal(questions.length, 7);
    assert.deepEqual(questions[0], { day: today(0), at: today(21, 30) });
    assert.deepEqual(asked(today(20), true), [5, 6, 7, 8, 9, 10, 11]);
  });

  it('leaves tonight out once the goal is reached, or its time has gone', () => {
    assert.deepEqual(asked(today(20), false), [6, 7, 8, 9, 10, 11]);
    assert.deepEqual(asked(today(22), true), [6, 7, 8, 9, 10, 11]);
  });
});
