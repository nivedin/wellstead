/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, startOfDay, startOfWeek } from './days';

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
});
