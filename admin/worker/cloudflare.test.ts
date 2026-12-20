import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bucketsOf, readCloudflare, shapeErrors, shapeMetrics, shapeVersions, type MetricsData } from './cloudflare';

const NOW = Date.parse('2026-12-18T17:42:10Z');

const empty: MetricsData = {
  api: [], apiBy: [], statuses: [], versions: [], hosts: [], website: [],
  objects: [], objectTime: [], objectsBy: [], d1: [], d1Queries: [], d1Size: [],
};

test('buckets are the last 24 hours or the last days, oldest first', () => {
  const hours = bucketsOf('24h', NOW);
  assert.equal(hours.length, 24);
  assert.equal(new Date(hours[23]).toISOString(), '2026-12-18T17:00:00.000Z');
  const week = bucketsOf('7d', NOW);
  assert.deepEqual([week.length, new Date(week[0]).toISOString().slice(0, 10)], [7, '2026-12-12']);
  assert.equal(bucketsOf('30d', NOW).length, 30);
});

test('nothing is asked of Cloudflare without both secrets', async () => {
  const report = await readCloudflare({ CF_ACCOUNT_ID: 'acc' }, '7d', NOW, () => assert.fail('fetched'));
  assert.deepEqual([report.metrics, report.deploys, report.errors], [null, null, null]);
  assert.equal(report.buckets.length, 7);
});

test('a part Cloudflare refuses is null, and the rest still comes', async () => {
  const fetcher = (async (url: string) => {
    if (url.endsWith('/graphql')) return Response.json({ data: { viewer: { accounts: [empty] } } });
    if (url.includes('/versions')) return Response.json({ success: true, result: { items: [] } });
    return Response.json({ success: false, errors: [{ message: 'Forbidden' }] }, { status: 403 });
  }) as typeof fetch;
  const quiet = console.error;
  console.error = () => {};
  try {
    const report = await readCloudflare({ CF_ACCOUNT_ID: 'acc', CF_API_TOKEN: 't' }, '24h', NOW, fetcher);
    assert.equal(report.errors, null);
    assert.deepEqual(report.deploys, []);
    assert.equal(report.metrics?.api.requests, 0);
  } finally {
    console.error = quiet;
  }
});

test('metrics land in their buckets, times in milliseconds', () => {
  const days = bucketsOf('7d', NOW);
  const { shaped, versions } = shapeMetrics(
    {
      ...empty,
      api: [{ sum: { requests: 40, errors: 1 }, quantiles: { cpuTimeP50: 2245, cpuTimeP99: 11103, wallTimeP50: 37797, wallTimeP99: 2316467 } }],
      apiBy: [
        { dimensions: { at: '2026-12-18' }, sum: { requests: 30 } },
        { dimensions: { at: '2026-12-12' }, sum: { requests: 10 } },
        { dimensions: { at: '2026-11-01' }, sum: { requests: 99 } },
      ],
      versions: [{ dimensions: { scriptVersion: 'v-1' }, sum: { requests: 40 } }],
      hosts: [
        { dimensions: { hostname: 'www.googleapis.com', requestOutcome: 'completed' }, sum: { subrequests: 17 }, quantiles: { timeToResponseUsP50: 34000, timeToResponseUsP99: 141000 } },
        { dimensions: { hostname: '', requestOutcome: 'notDone' }, sum: { subrequests: 7 }, quantiles: { timeToResponseUsP50: 0, timeToResponseUsP99: 0 } },
        { dimensions: { hostname: 'api.anthropic.com', requestOutcome: 'completed' }, sum: { subrequests: 30 }, quantiles: { timeToResponseUsP50: 15.9e6, timeToResponseUsP99: 30.3e6 } },
      ],
      website: [
        { dimensions: { hostname: 'dailygoals-api.example.workers.dev' }, sum: { requests: 269 } },
        { dimensions: { hostname: 'dailygoals-admin.example.workers.dev' }, sum: { requests: 50 } },
      ],
      d1Size: [
        { dimensions: { date: '2026-12-17' }, max: { databaseSizeBytes: 100 } },
        { dimensions: { date: '2026-12-18' }, max: { databaseSizeBytes: 110 } },
      ],
    },
    days,
  );
  assert.deepEqual(shaped.api.requestsBy, [10, 0, 0, 0, 0, 0, 30]);
  assert.deepEqual([shaped.api.cpu, shaped.api.response.median], [{ median: 2.245, p99: 11.103 }, 37.797]);
  assert.equal(shaped.api.website, 269);
  assert.deepEqual(
    shaped.api.hosts.map((h) => [h.host, h.calls, h.median]),
    [['api.anthropic.com', 30, 15900], ['www.googleapis.com', 17, 34], ['Not finished', 7, null]],
  );
  assert.equal(shaped.d1.sizeBytes, 110);
  assert.equal(versions.get('v-1'), 40);
});

test('versions say what changed, newest first, never who changed it', () => {
  const versions = shapeVersions([
    { id: 'a', number: 31, metadata: { created_on: '2026-12-15T16:06:00Z', author_email: 'someone@example.com' } as never, annotations: { 'workers/triggered_by': 'upload' } },
    { id: 'b', number: 32, metadata: { created_on: '2026-12-18T17:54:00Z' }, annotations: { 'workers/message': 'a9b9587 Sync server' } },
    { id: 'c', number: 30, metadata: { created_on: '2026-12-15T13:05:00Z' }, annotations: { 'workers/triggered_by': 'secret' } },
  ]);
  assert.deepEqual(versions.map((v) => [v.version, v.change]), [[32, 'a9b9587 Sync server'], [31, 'Deploy'], [30, 'Secret changed']]);
  assert.ok(!JSON.stringify(versions).includes('example.com'));
});

test('logged errors are grouped by where and what, latest first', () => {
  const errors = shapeErrors([
    { timestamp: 1, $metadata: { error: 'Network connection lost.' }, $workers: { event: { request: { method: 'POST', path: '/sync' } } } },
    { timestamp: 5, $metadata: { error: 'Network connection lost.' }, $workers: { event: { request: { method: 'POST', path: '/sync' } } } },
    { timestamp: 9, $metadata: { message: 'Durable Object reset because its code was updated.' }, $workers: { executionModel: 'durableObject', entrypoint: 'UserData' } },
    { timestamp: 3, $metadata: { message: 'POST /auth/google Error: bad token', trigger: 'POST /auth/google' } },
    { timestamp: 4, $metadata: {} },
  ]);
  assert.deepEqual(
    errors.map((e) => [e.where, e.message, e.count, e.last]),
    [
      ['UserData', 'Durable Object reset because its code was updated.', 1, 9],
      ['POST /sync', 'Network connection lost.', 2, 5],
      ['POST /auth/google', 'POST /auth/google Error: bad token', 1, 3],
    ],
  );
});
