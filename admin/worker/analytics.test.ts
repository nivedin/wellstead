import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lastDays, lastHours, planPeriod, readUsage, shapeUsage, type UsageData } from './analytics';

const NOW = Date.parse('2026-12-18T17:42:10Z');
const PERIOD = { since: '2026-12-18', renews: '2027-01-18' };

const empty: UsageData = {
  days: [],
  hours: [],
  accountDays: [],
  accountHours: [],
  today: [],
  planWorkers: [],
  planCalls: [],
  planObjects: [],
  planD1: [],
  objectStorage: [],
  d1Storage: [],
};

test('the plan renews on its billing day, or the last day of a shorter month', () => {
  assert.deepEqual(planPeriod(18, NOW), PERIOD);
  assert.deepEqual(planPeriod(18, Date.parse('2026-12-17T23:59:59Z')), { since: '2026-11-18', renews: '2026-12-18' });
  assert.deepEqual(planPeriod(18, Date.parse('2027-01-05T00:00:00Z')), { since: '2026-12-18', renews: '2027-01-18' });
  assert.deepEqual(planPeriod(31, Date.parse('2027-02-28T12:00:00Z')), { since: '2027-02-28', renews: '2027-03-31' });
  assert.deepEqual(planPeriod(31, Date.parse('2027-02-27T12:00:00Z')), { since: '2027-01-31', renews: '2027-02-28' });
});

test('days and hours end at today and this hour', () => {
  const days = lastDays(NOW, 30);
  assert.equal(days.length, 30);
  assert.equal(days[0], '2026-11-19');
  assert.equal(days[29], '2026-12-18');
  const hours = lastHours(NOW, 24);
  assert.equal(hours[23], Date.parse('2026-12-18T17:00:00Z'));
  assert.equal(hours[0], Date.parse('2026-12-17T18:00:00Z'));
});

test('lays the numbers out a day and an hour at a time, with nothing where Cloudflare has nothing', () => {
  const usage = shapeUsage(
    {
      ...empty,
      days: [
        { dimensions: { date: '2026-12-18' }, sum: { rowsWritten: 105602 } },
        { dimensions: { date: '2026-11-19' }, sum: { rowsWritten: 510 } },
        { dimensions: { date: '2026-11-01' }, sum: { rowsWritten: 9 } },
      ],
      hours: [{ dimensions: { datetimeHour: '2026-12-18T16:00:00Z' }, sum: { rowsWritten: 58086 } }],
      accountDays: [
        { dimensions: { date: '2026-12-18', name: 'a' }, sum: { rowsWritten: 100 } },
        { dimensions: { date: '2026-12-17', name: 'a' }, sum: { rowsWritten: 5 } },
        { dimensions: { date: '2026-12-18', name: null }, sum: { rowsWritten: 7 } },
      ],
      accountHours: [
        { dimensions: { name: 'a' }, sum: { rowsWritten: 60 } },
        { dimensions: { name: 'b' }, sum: { rowsWritten: 3 } },
      ],
      today: [{ sum: { requests: 780, errors: 2 } }],
    },
    NOW,
    PERIOD,
  );
  assert.equal(usage.days.length, 30);
  assert.deepEqual(usage.days[0], { date: '2026-11-19', rowsWritten: 510 });
  assert.deepEqual(usage.days[29], { date: '2026-12-18', rowsWritten: 105602 });
  assert.equal(usage.days.reduce((total, d) => total + d.rowsWritten, 0), 106112);
  assert.equal(usage.hours.length, 24);
  assert.deepEqual(usage.hours[22], { at: Date.parse('2026-12-18T16:00:00Z'), rowsWritten: 58086 });
  assert.equal(usage.hours[23].rowsWritten, 0);
  assert.deepEqual(Object.keys(usage.accounts).sort(), ['a', 'b']);
  assert.deepEqual(usage.accounts.a.days.slice(-2), [5, 100]);
  assert.equal(usage.accounts.a.past24h, 60);
  assert.deepEqual(usage.accounts.b, { days: Array(30).fill(0), past24h: 3 });
  assert.deepEqual(usage.today, { requests: 780, errors: 2 });
});

test('counts the plan since it renewed, with storage from the latest day across every namespace', () => {
  const { plan } = shapeUsage(
    {
      ...empty,
      planWorkers: [{ sum: { requests: 780, cpuTimeUs: 2_170_500 } }],
      planCalls: [{ sum: { requests: 742 } }],
      planObjects: [{ sum: { duration: 8.4, rowsRead: 56689, rowsWritten: 105602 } }],
      planD1: [{ sum: { rowsRead: 1920, rowsWritten: 104 } }],
      objectStorage: [
        { dimensions: { date: '2026-12-18' }, max: { storedBytes: 18_000_000 } },
        { dimensions: { date: '2026-12-18' }, max: { storedBytes: 874_368 } },
        { dimensions: { date: '2026-12-17' }, max: { storedBytes: 6_840_320 } },
      ],
      d1Storage: [{ dimensions: { date: '2026-12-18' }, max: { databaseSizeBytes: 110_592 } }],
    },
    NOW,
    PERIOD,
  );
  assert.deepEqual(plan, {
    ...PERIOD,
    workers: { requests: 780, cpuMs: 2170.5 },
    durableObjects: { requests: 742, gbSeconds: 8.4, rowsRead: 56689, rowsWritten: 105602, storedBytes: 18_874_368 },
    d1: { rowsRead: 1920, rowsWritten: 104, storedBytes: 110_592 },
  });
  assert.deepEqual(shapeUsage(empty, NOW, PERIOD).plan.durableObjects.storedBytes, 0);
});

test('reads nothing without the secrets, and throws on an answer with errors', async () => {
  let asked = 0;
  const fetcher = (async () => {
    asked++;
    return Response.json({ data: null, errors: [{ message: 'not authorized' }] });
  }) as typeof fetch;
  assert.equal(await readUsage({}, 18, NOW, fetcher), null);
  assert.equal(await readUsage({ CF_ACCOUNT_ID: 'x' }, 18, NOW, fetcher), null);
  assert.equal(asked, 0);
  await assert.rejects(readUsage({ CF_ACCOUNT_ID: 'x', CF_API_TOKEN: 't' }, 18, NOW, fetcher), /not authorized/);
});

test('asks for the right window', async () => {
  let variables: Record<string, string> = {};
  const fetcher = (async (_: unknown, init?: RequestInit) => {
    variables = JSON.parse(String(init?.body)).variables;
    return Response.json({ data: { viewer: { accounts: [empty] } } });
  }) as typeof fetch;
  const usage = await readUsage({ CF_ACCOUNT_ID: 'acct', CF_API_TOKEN: 't' }, 18, NOW, fetcher);
  assert.deepEqual(variables, {
    account: 'acct',
    since: '2026-11-19',
    hourFrom: '2026-12-17T18:00:00Z',
    planFrom: '2026-12-18',
    today: '2026-12-18',
  });
  assert.equal(usage?.days.length, 30);
});
