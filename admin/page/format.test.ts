import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ago, bytes, clock, day, initials, ms, seconds, short, tick } from './format';

const NOW = Date.parse('2026-12-18T17:15:00Z');

test('numbers are exact while short, compact past ten thousand', () => {
  assert.equal(short(2833), '2,833');
  assert.equal(short(105602), '105.6K');
  assert.equal(short(50_000_000), '50M');
  assert.equal(short(25e9), '25B');
  assert.equal(tick(500), '500');
  assert.equal(tick(1500), '1.5K');
  assert.equal(tick(120_000), '120K');
});

test('sizes are in decimal units', () => {
  assert.equal(bytes(512), '512 B');
  assert.equal(bytes(110_592), '110.6 KB');
  assert.equal(bytes(18_874_368), '18.9 MB');
  assert.equal(bytes(5e9), '5 GB');
});

test('times are UTC, and recent ones say how long ago', () => {
  assert.equal(day(Date.parse('2026-11-20T23:30:00Z'), NOW), 'Nov 20');
  assert.equal(day(Date.parse('2025-12-31T10:00:00Z'), NOW), 'Dec 31, 2025');
  assert.equal(clock(NOW), '17:15');
  assert.equal(ago(null, NOW), 'Never');
  assert.equal(ago(NOW - 20_000, NOW), 'Just now');
  assert.equal(ago(NOW - 12 * 60_000, NOW), '12 min ago');
  assert.equal(ago(NOW - 3 * 3_600_000, NOW), '3 h ago');
  assert.equal(ago(NOW - 30 * 3_600_000, NOW), 'Yesterday');
  assert.equal(ago(Date.parse('2026-12-15T09:00:00Z'), NOW), 'Dec 15');
});

test('initials come from the name, or the email when there is none', () => {
  assert.equal(initials('Hana Sato', 'hana@example.com'), 'HS');
  assert.equal(initials('Cher', 'cher@example.com'), 'C');
  assert.equal(initials('', 'hana.sato@example.com'), 'HS');
  assert.equal(initials('', ''), '?');
});

test('times keep two figures that matter', () => {
  assert.equal(ms(0.183), '0.18 ms');
  assert.equal(ms(7.377), '7.4 ms');
  assert.equal(ms(37.8), '38 ms');
  assert.equal(ms(2316.5), '2.3 s');
  assert.equal(seconds(32.16), '32 s');
  assert.equal(seconds(297.25), '5 min');
  assert.equal(seconds(7560), '2.1 h');
});
