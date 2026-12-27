/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { yearMonths } from '../training';
import { daysOf, monthAt, settings, studsIn } from './studs';

describe('a year of studs', () => {
  const page = studsIn(350);
  const year = yearMonths(new Date(2026, 5, 1).getTime());

  it('has every day of the year once, each month inside its own room', () => {
    const days = year.flatMap((month) => daysOf(month, page));
    assert.equal(days.length, 365);
    assert.equal(new Set(days.map((d) => d.day)).size, 365);
    for (const { x, y } of days) {
      assert.ok(x > 0 && x < page.month.width, `${x}`);
      assert.ok(y > 25 && y < page.month.height, `${y}`);
    }
  });

  it('has room for names in large text', () => {
    const large = studsIn(350, 1.3);
    assert.equal(daysOf(year[5], large)[0].y - daysOf(year[5], page)[0].y, 7.5);
    assert.equal(large.month.height - page.month.height, 7.5);
    assert.equal(large.day, page.day);
  });

  it('starts its weeks on Monday', () => {
    // 1 June 2026 is a Monday, 1 March a Sunday.
    const column = (month: number) => Math.round((daysOf(year[month], page)[0].x - page.day / 2) / page.pitch);
    assert.equal(column(5), 0);
    assert.equal(column(2), 6);
  });

  it('fills the page, whatever its width', () => {
    for (const [width, setting] of [320, 350, 388, 720].flatMap((width) => [
      [width, settings.small] as const,
      [width, settings.large] as const,
    ])) {
      const at = studsIn(width, 1, setting);
      const last = monthAt(11, at);
      assert.ok(Math.abs(last.x + at.month.width - width) < 1e-6);
      assert.ok(last.y > at.month.height);
    }
  });
});
