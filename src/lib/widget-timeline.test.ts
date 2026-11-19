/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, startOfDay, startOfWeek, weekdayNames } from './days';
import type { WidgetData } from './widget-data';
import { mergeSteps, thisWeekAt, upNextAt, widgetTimeline, withStartKey, type StepsReading } from './widget-timeline';

// Where clocks change, so the midnights cross a daylight-saving change. Each test file runs in its own process.
process.env.TZ = 'Europe/London';

const KEY = 'k/ey 1';
// A Thursday.
const today = () => startOfDay(new Date(2026, 10, 5, 12).getTime());
const now = () => today() + 15 * 3_600_000;

const data = (
  over: { upNext?: Partial<WidgetData['upNext']>; week?: Partial<WidgetData['week']> } = {},
): WidgetData => ({
  day: today(),
  upNext: {
    label: 'Today',
    name: 'Push Day',
    exercises: 'Bench Press, Row',
    reason: 'Chest recovered',
    action: 'Start',
    url: 'dailygoals://start?template=t%2Fx',
    ...over.upNext,
  },
  week: {
    start: startOfWeek(today()),
    days: [true, false, false, true, false, false, false],
    count: 2,
    streak: 5,
    stepGoal: 8000,
    ...over.week,
  },
  colors: { fill: '#8C1D40', base: '#14050B', left: '#B0244F', right: '#D9506F', low: '#FFC9D3' },
});

const reading = (days: number[], at = now(), start = startOfWeek(today())): StepsReading => ({ start, days, at });

describe('withStartKey', () => {
  it('keys only the links that start a workout', () => {
    assert.equal(withStartKey('dailygoals://start', KEY), 'dailygoals://start?key=k%2Fey%201');
    assert.equal(withStartKey('dailygoals://start?template=t%2Fx', 'a'), 'dailygoals://start?template=t%2Fx&key=a');
    assert.equal(withStartKey('dailygoals://start?planned=1', 'a'), 'dailygoals://start?planned=1&key=a');
    assert.equal(withStartKey('dailygoals://workout', 'a'), 'dailygoals://workout');
    assert.equal(withStartKey('dailygoals://profile', 'a'), 'dailygoals://profile');
    assert.equal(withStartKey('dailygoals://', 'a'), 'dailygoals://');
    assert.equal(withStartKey('dailygoals://starting', 'a'), 'dailygoals://starting');
  });
});

describe('upNextAt', () => {
  it('keeps the day and the reason on the day written', () => {
    assert.deepEqual(upNextAt(data(), now(), 'a'), {
      label: 'Today',
      name: 'Push Day',
      exercises: 'Bench Press, Row',
      reason: 'Chest recovered',
      action: 'Start',
      url: 'dailygoals://start?template=t%2Fx&key=a',
      colors: data().colors,
    });
  });

  it('drops them from the next day on', () => {
    for (const label of ['Today', 'Tomorrow', 'Saturday', 'Up Next']) {
      const props = upNextAt(data({ upNext: { label } }), addDays(today(), 1), 'a');
      assert.equal(props.label, 'Up Next');
      assert.equal('reason' in props, false);
      assert.equal(props.name, 'Push Day');
      assert.equal(props.exercises, 'Bench Press, Row');
      assert.equal(props.url, 'dailygoals://start?template=t%2Fx&key=a');
    }
  });

  it('keeps a workout in progress as it is', () => {
    const upNext = {
      label: 'In Progress',
      name: 'Squat',
      exercises: null,
      reason: 'Set 2 of 3 · 70 kg × 5',
      action: 'Resume' as const,
      url: 'dailygoals://workout',
    };
    const props = upNextAt(data({ upNext }), addDays(today(), 3), 'a');
    assert.equal(props.label, 'In Progress');
    assert.equal(props.reason, 'Set 2 of 3 · 70 kg × 5');
    assert.equal(props.url, 'dailygoals://workout');
    assert.equal('exercises' in props, false);
  });

  it('leaves out an empty label', () => {
    const empty = data({ upNext: { label: '', url: 'dailygoals://start' } });
    assert.equal('label' in upNextAt(empty, now(), 'a'), false);
    assert.equal('label' in upNextAt(empty, addDays(today(), 1), 'a'), false);
    assert.equal(upNextAt(empty, now(), KEY).url, 'dailygoals://start?key=k%2Fey%201');
  });
});

describe('thisWeekAt', () => {
  it('shows the week as written', () => {
    const props = thisWeekAt(data(), null, now(), false);
    assert.equal(props.count, 2);
    assert.equal(props.streak, 5);
    assert.deepEqual(
      props.days.map((d) => d.trained),
      [true, false, false, true, false, false, false],
    );
    assert.deepEqual(
      props.days.map((d) => d.today),
      [false, false, false, true, false, false, false],
    );
    assert.deepEqual(
      props.days.map((d) => d.letter),
      weekdayNames('narrow'),
    );
    assert.equal(props.fill, '#8C1D40');
  });

  it('starts a new week empty, and keeps the streak only for a week with workouts', () => {
    const monday = addDays(startOfWeek(today()), 7);
    const props = thisWeekAt(data(), reading([1, 2, 3, 4, 0, 0, 0]), monday, false);
    assert.equal(props.count, 0);
    assert.equal(props.streak, 5);
    assert.equal(props.bars, false);
    assert.equal(props.steps, '–');
    assert.ok(props.days.every((d) => !d.trained && d.bar === undefined));
    assert.equal(props.days[0].today, true);

    const idle = data({ week: { count: 0, days: Array(7).fill(false), streak: 3 } });
    assert.equal(thisWeekAt(idle, null, now(), false).streak, 3);
    assert.equal(thisWeekAt(idle, null, monday, false).streak, 0);
    assert.equal(thisWeekAt(data(), null, addDays(monday, 7), false).streak, 0);
  });

  it("shows today's steps once read today", () => {
    const steps = reading([1000, 2000, 0, 6420, 0, 0, 0]);
    assert.equal(thisWeekAt(data(), steps, now(), false).steps, (6420).toLocaleString());
    assert.equal(thisWeekAt(data(), steps, addDays(today(), 1), false).steps, '–');
    const yesterday = reading([1000, 2000, 0, 6420, 0, 0, 0], today() - 1);
    assert.equal(thisWeekAt(data(), yesterday, now(), false).steps, '–');
    assert.equal(thisWeekAt(data(), yesterday, now(), false).bars, true);
    const lastWeek = reading([1000, 2000, 0, 6420, 0, 0, 0], now(), addDays(startOfWeek(today()), -7));
    assert.equal(thisWeekAt(data(), lastWeek, now(), false).steps, '–');
    assert.equal(thisWeekAt(data(), lastWeek, now(), false).bars, false);
  });

  it('leaves the steps out with them off', () => {
    const props = thisWeekAt(data(), null, now(), false);
    assert.equal('steps' in props, false);
    assert.equal(props.bars, false);
  });

  it('draws a bar for each day so far with steps, against the goal or the most', () => {
    const props = thisWeekAt(data(), reading([4000, 1000, 0, 3000, 500, 0, 0]), now(), false);
    assert.deepEqual(
      props.days.map((d) => d.bar),
      [0.5, 10 / 36, undefined, 0.375, undefined, undefined, undefined],
    );
    const big = thisWeekAt(data(), reading([16000, 0, 0, 8000, 0, 0, 0]), now(), false);
    assert.equal(big.days[0].bar, 1);
    assert.equal(big.days[3].bar, 0.5);
    assert.equal(big.days[3].today, true);
  });

  it('says the chart in words', () => {
    const names = weekdayNames('long');
    const props = thisWeekAt(data(), reading([1000, 0, 0, 2000, 5000, 0, 0]), now(), false);
    assert.equal(
      props.label,
      `Trained ${names[0]}, ${names[3]}. ${names[0]} ${(1000).toLocaleString()} steps. ${names[3]} ${(2000).toLocaleString()} steps`,
    );
    const none = thisWeekAt(data({ week: { count: 0, days: Array(7).fill(false) } }), null, now(), false);
    assert.equal(none.label, 'No workouts this week');
  });

  it('marks no today on the entry that stays', () => {
    assert.ok(thisWeekAt(data(), null, now(), true).days.every((d) => !d.today));
  });
});

describe('mergeSteps', () => {
  const week = data().week;
  const prev = reading([1, 2, 3, 0, 0, 0, 0], 5);

  it('keeps the last reading until steps are read', () => {
    assert.equal(mergeSteps(prev, week, 10), prev);
    assert.equal(mergeSteps(null, week, 10), null);
  });

  it('clears it with steps off', () => {
    assert.equal(mergeSteps(prev, { ...week, steps: null }, 10), null);
  });

  it('takes a new reading as read now', () => {
    const days = [9, 8, 7, 6, 0, 0, 0];
    assert.deepEqual(mergeSteps(prev, { ...week, steps: days }, 10), { start: week.start, days, at: 10 });
  });
});

describe('widgetTimeline', () => {
  it('writes now and each midnight of the next two weeks', () => {
    // 2026's clocks go back on 25 October in London: start a week before.
    const at = new Date(2026, 9, 20, 18, 30).getTime();
    const written = data({ week: { start: startOfWeek(startOfDay(at)) } });
    const { upNext, thisWeek } = widgetTimeline({ ...written, day: startOfDay(at) }, null, at, 'a');
    assert.equal(upNext.length, 15);
    assert.equal(thisWeek.length, 15);
    assert.equal(upNext[0].date.getTime(), at);
    for (let i = 1; i < 15; i++) {
      const date = thisWeek[i].date;
      assert.equal(date.getTime(), addDays(startOfDay(at), i));
      assert.equal(date.getHours(), 0);
      assert.equal(upNext[i].date.getTime(), date.getTime());
    }
    assert.ok(thisWeek[14].props.days.every((d) => !d.today));
    assert.ok(thisWeek[13].props.days.some((d) => d.today));
  });

  it('puts nothing null in what it writes', () => {
    const empty = data({
      upNext: { label: '', exercises: null, reason: null, url: 'dailygoals://start' },
      week: { steps: null },
    });
    const { upNext, thisWeek } = widgetTimeline(empty, null, now(), 'a');
    const hasNull = (value: unknown): boolean =>
      value === null ||
      value === undefined ||
      (typeof value === 'object' && Object.values(value as object).some(hasNull));
    for (const entry of [...upNext, ...thisWeek])
      assert.equal(hasNull(entry.props), false, JSON.stringify(entry.props));
    const stepped = widgetTimeline(data(), reading([1, 0, 0, 3, 0, 0, 0]), now(), 'a');
    for (const entry of stepped.thisWeek) assert.equal(hasNull(entry.props), false, JSON.stringify(entry.props));
  });
});
