/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addDays,
  daysAgo,
  formatDay,
  otherYear,
  recentDay,
  sameTimeOn,
  startOfDay,
  startOfWeek,
  weekdayNames,
} from './days';

describe('days', () => {
  it('finds midnight and the Monday of the week', () => {
    const thursday = startOfDay(new Date(2026, 10, 5, 15, 30).getTime());
    assert.equal(thursday, new Date(2026, 10, 5).getTime());
    assert.equal(addDays(thursday, 1), new Date(2026, 10, 6).getTime());
    assert.equal(startOfWeek(thursday), new Date(2026, 10, 2).getTime());
    const sunday = new Date(2026, 10, 8).getTime();
    assert.equal(startOfWeek(sunday), new Date(2026, 10, 2).getTime());
    assert.equal(startOfWeek(new Date(2026, 10, 2).getTime()), new Date(2026, 10, 2).getTime());
  });

  it('puts a time of day on another day', () => {
    const now = new Date(2026, 10, 10, 14, 5, 30, 250).getTime();
    const day = new Date(2026, 10, 3).getTime();
    assert.equal(sameTimeOn(day, now), new Date(2026, 10, 3, 14, 5, 30, 250).getTime());
    assert.equal(startOfDay(sameTimeOn(day, now)), day);
    assert.equal(sameTimeOn(startOfDay(now), now), now);
    // Across a month's end and a daylight-saving change, it stays on the day asked for.
    const march = new Date(2026, 2, 29).getTime();
    assert.equal(startOfDay(sameTimeOn(march, new Date(2026, 10, 10, 23, 59).getTime())), march);
  });

  it('names today and yesterday, and dates the days before', () => {
    const today = new Date(2026, 10, 10).getTime();
    assert.equal(recentDay(today + 9 * 3_600_000, today), 'Today');
    assert.equal(recentDay(addDays(today, -1) + 23 * 3_600_000, today), 'Yesterday');
    const saturday = new Date(2026, 10, 7, 8).getTime();
    assert.equal(recentDay(saturday, today), formatDay(saturday, today));
    assert.match(formatDay(saturday, today), /7/);
    assert.doesNotMatch(formatDay(saturday, today), /2026/);
    assert.match(formatDay(new Date(2025, 10, 7).getTime(), today), /2025/);
    assert.equal(otherYear(new Date(2025, 11, 31, 23).getTime(), today), 2025);
    assert.equal(otherYear(new Date(2026, 0, 1).getTime(), today), null);
  });

  it('starts the week on Monday', () => {
    const names = weekdayNames();
    assert.equal(names.length, 7);
    assert.equal(names[0], new Date(2026, 10, 2).toLocaleDateString(undefined, { weekday: 'short' }));
    assert.equal(names[6], new Date(2026, 10, 8).toLocaleDateString(undefined, { weekday: 'short' }));
    assert.equal(new Set(names).size, 7);
    assert.equal(weekdayNames('narrow')[0], new Date(2026, 10, 2).toLocaleDateString(undefined, { weekday: 'narrow' }));
    assert.equal(weekdayNames('long')[6], new Date(2026, 10, 8).toLocaleDateString(undefined, { weekday: 'long' }));
  });
});

describe('daysAgo', () => {
  const today = new Date(2026, 11, 16).getTime();
  it('counts recent days, then gives the date', () => {
    assert.equal(daysAgo(today + 9 * 3_600_000, today), 'Today');
    assert.equal(daysAgo(addDays(today, -1) + 20 * 3_600_000, today), 'Yesterday');
    assert.equal(daysAgo(addDays(today, -5), today), '5 days ago');
    assert.equal(daysAgo(addDays(today, -20), today), formatDay(addDays(today, -20), today));
  });
});
