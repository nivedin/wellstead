import { graphql, lastDays, lastHours, type CloudflareSecrets } from './analytics';

export type Range = '24h' | '7d' | '30d';
export const RANGES: Range[] = ['24h', '7d', '30d'];

/** What `GET /api/cloudflare?range=` answers. Each part is null when Cloudflare didn't give it, or the secrets aren't set. */
export type CloudflareReport = {
  now: number;
  range: Range;
  /** Where each bar starts: the hour (ms) for 24 hours, otherwise the day (UTC). */
  buckets: number[];
  metrics: Metrics | null;
  deploys: Deploy[] | null;
  /** The API Worker's errors in its logs, the last 7 days, most recent first. */
  errors: LoggedError[] | null;
};

/** Times are in milliseconds. */
export type Metrics = {
  api: {
    requests: number;
    errors: number;
    cpu: Spread;
    response: Spread;
    website: number;
    requestsBy: number[];
    statuses: { code: number; requests: number }[];
    hosts: { host: string; calls: number; median: number | null; p99: number | null }[];
  };
  objects: {
    calls: number;
    errors: number;
    response: Spread;
    cpu: Spread;
    activeSeconds: number;
    gbSeconds: number;
    peakMemory: number;
    rowsWrittenBy: number[];
    rowsReadBy: number[];
  };
  d1: {
    readQueries: number;
    writeQueries: number;
    rowsRead: number;
    rowsWritten: number;
    time: Spread;
    sizeBytes: number;
    queries: { sql: string; calls: number; rowsRead: number; rowsWritten: number; median: number }[];
  };
};

export type Spread = { median: number; p99: number };
export type Deploy = { at: number; version: number; change: string; requests: number };
export type LoggedError = { last: number; where: string; message: string; count: number };

const API = 'dailygoals-api';
const ACCOUNT = 'https://api.cloudflare.com/client/v4/accounts';
type Fetcher = typeof fetch;

/** Every part is null while the secrets aren't set. */
export async function readCloudflare(
  secrets: CloudflareSecrets,
  range: Range,
  now: number,
  fetcher: Fetcher = fetch,
): Promise<CloudflareReport> {
  const { CF_ACCOUNT_ID: account, CF_API_TOKEN: token } = secrets;
  const buckets = bucketsOf(range, now);
  if (!account || !token) return { now, range, buckets, metrics: null, deploys: null, errors: null };
  const [metrics, versions, errors] = await Promise.all([
    soft('metrics', () => readMetrics(account, token, range, buckets, now, fetcher)),
    soft('deploys', () => readVersions(account, token, fetcher)),
    soft('logs', () => readErrors(account, token, now, fetcher)),
  ]);
  const deploys = versions && versions.map(({ id, ...v }) => ({ ...v, requests: metrics?.versions.get(id) ?? 0 }));
  return { now, range, buckets, metrics: metrics && metrics.shaped, deploys, errors };
}

async function soft<T>(part: string, read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (e) {
    console.error(`Admin: no ${part} from Cloudflare`, e);
    return null;
  }
}

export function bucketsOf(range: Range, now: number): number[] {
  return range === '24h' ? lastHours(now, 24) : lastDays(now, range === '7d' ? 7 : 30).map((date) => Date.parse(date));
}

const query = (bucket: 'datetimeHour' | 'date') => {
  const api = `{ datetimeHour_geq: $from, scriptName: "${API}" }`;
  const all = '{ datetimeHour_geq: $from }';
  return `query ($account: String!, $from: Time!, $sizeFrom: Date!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      api: workersInvocationsAdaptive(limit: 1, filter: ${api}) { sum { requests errors } quantiles { cpuTimeP50 cpuTimeP99 wallTimeP50 wallTimeP99 } }
      apiBy: workersInvocationsAdaptive(limit: 1000, filter: ${api}) { dimensions { at: ${bucket} } sum { requests } }
      statuses: workersInvocationsAdaptive(limit: 20, filter: ${api}, orderBy: [sum_requests_DESC]) { dimensions { httpResponseStatus } sum { requests } }
      versions: workersInvocationsAdaptive(limit: 200, filter: ${api}) { dimensions { scriptVersion } sum { requests } }
      hosts: workersSubrequestsAdaptiveGroups(limit: 100, filter: ${api}) { dimensions { hostname requestOutcome } sum { subrequests } quantiles { timeToResponseUsP50 timeToResponseUsP99 } }
      website: workersAssetsRequestsAdaptiveGroups(limit: 20, filter: ${all}) { dimensions { hostname } sum { requests } }
      objects: durableObjectsInvocationsAdaptiveGroups(limit: 1, filter: ${api}) { sum { requests errors } quantiles { wallTimeP50 wallTimeP99 cpuTimeP50 cpuTimeP99 } }
      objectTime: durableObjectsPeriodicGroups(limit: 1, filter: ${all}) { sum { activeTime duration } max { memoryUsageBytes } }
      objectsBy: durableObjectsPeriodicGroups(limit: 1000, filter: ${all}) { dimensions { at: ${bucket} } sum { rowsRead rowsWritten } }
      d1: d1AnalyticsAdaptiveGroups(limit: 1, filter: ${all}) { sum { readQueries writeQueries rowsRead rowsWritten } quantiles { queryBatchTimeMsP50 queryBatchTimeMsP99 } }
      d1Queries: d1QueriesAdaptiveGroups(limit: 10, filter: ${all}, orderBy: [sum_rowsRead_DESC]) { count dimensions { query } sum { rowsRead rowsWritten } quantiles { queryDurationMsP50 } }
      d1Size: d1StorageAdaptiveGroups(limit: 20, filter: { date_geq: $sizeFrom }, orderBy: [date_DESC]) { dimensions { date databaseId } max { databaseSizeBytes } }
    }
  }
}`;
};

type Q<K extends string> = Record<K, number>;
export type MetricsData = {
  api: { sum: Q<'requests' | 'errors'>; quantiles: Q<'cpuTimeP50' | 'cpuTimeP99' | 'wallTimeP50' | 'wallTimeP99'> }[];
  apiBy: { dimensions: { at: string }; sum: Q<'requests'> }[];
  statuses: { dimensions: { httpResponseStatus: number }; sum: Q<'requests'> }[];
  versions: { dimensions: { scriptVersion: string }; sum: Q<'requests'> }[];
  hosts: { dimensions: { hostname: string; requestOutcome: string }; sum: Q<'subrequests'>; quantiles: Q<'timeToResponseUsP50' | 'timeToResponseUsP99'> }[];
  website: { dimensions: { hostname: string }; sum: Q<'requests'> }[];
  objects: { sum: Q<'requests' | 'errors'>; quantiles: Q<'wallTimeP50' | 'wallTimeP99' | 'cpuTimeP50' | 'cpuTimeP99'> }[];
  objectTime: { sum: Q<'activeTime' | 'duration'>; max: Q<'memoryUsageBytes'> }[];
  objectsBy: { dimensions: { at: string }; sum: Q<'rowsRead' | 'rowsWritten'> }[];
  d1: { sum: Q<'readQueries' | 'writeQueries' | 'rowsRead' | 'rowsWritten'>; quantiles: Q<'queryBatchTimeMsP50' | 'queryBatchTimeMsP99'> }[];
  d1Queries: { count: number; dimensions: { query: string }; sum: Q<'rowsRead' | 'rowsWritten'>; quantiles: Q<'queryDurationMsP50'> }[];
  d1Size: { dimensions: { date: string }; max: Q<'databaseSizeBytes'> }[];
};

async function readMetrics(account: string, token: string, range: Range, buckets: number[], now: number, fetcher: Fetcher) {
  const variables = {
    account,
    from: new Date(buckets[0]).toISOString().replace('.000Z', 'Z'),
    sizeFrom: lastDays(now, 3)[0],
  };
  const data = await graphql<MetricsData>(token, query(range === '24h' ? 'datetimeHour' : 'date'), variables, fetcher);
  return shapeMetrics(data, buckets);
}

export function shapeMetrics(data: MetricsData, buckets: number[]): { shaped: Metrics; versions: Map<string, number> } {
  const index = new Map(buckets.map((at, i) => [at, i]));
  const spread = (median = 0, p99 = 0) => ({ median, p99 });
  const by = <T extends { dimensions: { at: string } }>(rows: T[], value: (row: T) => number) => {
    const out = buckets.map(() => 0);
    for (const row of rows) {
      const i = index.get(Date.parse(row.dimensions.at));
      if (i !== undefined) out[i] += value(row);
    }
    return out;
  };
  const api = data.api[0];
  const objects = data.objects[0];
  const time = data.objectTime[0];
  const d1 = data.d1[0];

  const hosts = new Map<string, { calls: number; median: number | null; p99: number | null }>();
  for (const row of data.hosts) {
    // A call that never got an answer has no time to count.
    const answered = row.dimensions.requestOutcome === 'completed';
    const host = answered ? row.dimensions.hostname || 'Unknown' : 'Not finished';
    const before = hosts.get(host);
    const calls = row.sum.subrequests;
    if (!before) hosts.set(host, { calls, median: answered ? row.quantiles.timeToResponseUsP50 / 1000 : null, p99: answered ? row.quantiles.timeToResponseUsP99 / 1000 : null });
    else before.calls += calls;
  }

  const sizes = data.d1Size;
  const latest = sizes.reduce((top, row) => (row.dimensions.date > top ? row.dimensions.date : top), '');

  return {
    versions: new Map(data.versions.map((row) => [row.dimensions.scriptVersion, row.sum.requests])),
    shaped: {
      api: {
        requests: api?.sum.requests ?? 0,
        errors: api?.sum.errors ?? 0,
        cpu: spread((api?.quantiles.cpuTimeP50 ?? 0) / 1000, (api?.quantiles.cpuTimeP99 ?? 0) / 1000),
        response: spread((api?.quantiles.wallTimeP50 ?? 0) / 1000, (api?.quantiles.wallTimeP99 ?? 0) / 1000),
        website: data.website.filter((row) => row.dimensions.hostname.startsWith(`${API}.`)).reduce((n, row) => n + row.sum.requests, 0),
        requestsBy: by(data.apiBy, (row) => row.sum.requests),
        statuses: data.statuses.filter((row) => row.dimensions.httpResponseStatus > 0).map((row) => ({ code: row.dimensions.httpResponseStatus, requests: row.sum.requests })),
        hosts: [...hosts].map(([host, h]) => ({ host, ...h })).sort((a, b) => b.calls - a.calls),
      },
      objects: {
        calls: objects?.sum.requests ?? 0,
        errors: objects?.sum.errors ?? 0,
        response: spread((objects?.quantiles.wallTimeP50 ?? 0) / 1000, (objects?.quantiles.wallTimeP99 ?? 0) / 1000),
        cpu: spread((objects?.quantiles.cpuTimeP50 ?? 0) / 1000, (objects?.quantiles.cpuTimeP99 ?? 0) / 1000),
        activeSeconds: (time?.sum.activeTime ?? 0) / 1e6,
        gbSeconds: time?.sum.duration ?? 0,
        peakMemory: time?.max.memoryUsageBytes ?? 0,
        rowsWrittenBy: by(data.objectsBy, (row) => row.sum.rowsWritten),
        rowsReadBy: by(data.objectsBy, (row) => row.sum.rowsRead),
      },
      d1: {
        readQueries: d1?.sum.readQueries ?? 0,
        writeQueries: d1?.sum.writeQueries ?? 0,
        rowsRead: d1?.sum.rowsRead ?? 0,
        rowsWritten: d1?.sum.rowsWritten ?? 0,
        time: spread(d1?.quantiles.queryBatchTimeMsP50, d1?.quantiles.queryBatchTimeMsP99),
        sizeBytes: sizes.filter((row) => row.dimensions.date === latest).reduce((n, row) => n + row.max.databaseSizeBytes, 0),
        queries: data.d1Queries.map((row) => ({
          sql: row.dimensions.query.replace(/\s+/g, ' ').trim(),
          calls: row.count,
          rowsRead: row.sum.rowsRead,
          rowsWritten: row.sum.rowsWritten,
          median: row.quantiles.queryDurationMsP50,
        })),
      },
    },
  };
}

type Version = {
  id: string;
  number: number;
  metadata?: { created_on?: string };
  annotations?: Record<string, string | undefined>;
};

/** The API Worker's last versions: each deploy, and each change of a secret. Never who made it. */
async function readVersions(account: string, token: string, fetcher: Fetcher): Promise<(Omit<Deploy, 'requests'> & { id: string })[]> {
  const body = await rest<{ items: Version[] }>(fetcher, token, `${ACCOUNT}/${account}/workers/scripts/${API}/versions?per_page=8`);
  return shapeVersions(body.items);
}

export function shapeVersions(items: Version[]): (Omit<Deploy, 'requests'> & { id: string })[] {
  return items
    .map((v) => ({
      id: v.id,
      at: Date.parse(v.metadata?.created_on ?? ''),
      version: v.number,
      change: v.annotations?.['workers/message'] || (v.annotations?.['workers/triggered_by'] === 'secret' ? 'Secret changed' : 'Deploy'),
    }))
    .filter((v) => Number.isFinite(v.at))
    .sort((a, b) => b.at - a.at)
    .slice(0, 8);
}

type LogEvent = {
  timestamp?: number;
  $metadata?: { error?: string; message?: string; trigger?: string; level?: string };
  $workers?: { entrypoint?: string; executionModel?: string; outcome?: string; event?: { request?: { method?: string; path?: string } } };
};

/** Errors in the API Worker's logs: thrown and logged, grouped by where and what. Logs keep 7 days. */
async function readErrors(account: string, token: string, now: number, fetcher: Fetcher): Promise<LoggedError[]> {
  const body = await rest<{ events?: { events?: LogEvent[] } }>(fetcher, token, `${ACCOUNT}/${account}/workers/observability/telemetry/query`, {
    queryId: 'admin-errors',
    timeframe: { from: now - 7 * 86_400_000, to: now },
    view: 'events',
    limit: 1000,
    parameters: {
      datasets: ['cloudflare-workers'],
      filters: [
        { key: '$metadata.service', operation: 'eq', type: 'string', value: API },
        {
          kind: 'group',
          filterCombination: 'or',
          filters: [
            { key: '$metadata.level', operation: 'eq', type: 'string', value: 'error' },
            { key: '$workers.outcome', operation: 'eq', type: 'string', value: 'exception' },
          ],
        },
      ],
    },
  });
  return shapeErrors(body.events?.events ?? []);
}

export function shapeErrors(events: LogEvent[]): LoggedError[] {
  const groups = new Map<string, LoggedError>();
  for (const e of events) {
    const message = (e.$metadata?.error || e.$metadata?.message || '').trim().slice(0, 300);
    if (!message || typeof e.timestamp !== 'number') continue;
    const request = e.$workers?.event?.request;
    const where =
      e.$workers?.executionModel === 'durableObject' && e.$workers.entrypoint
        ? e.$workers.entrypoint
        : request?.method && request.path
          ? `${request.method} ${request.path}`
          : e.$metadata?.trigger || '—';
    const key = `${where}\n${message}`;
    const group = groups.get(key);
    if (group) {
      group.count++;
      group.last = Math.max(group.last, e.timestamp);
    } else groups.set(key, { last: e.timestamp, where, message, count: 1 });
  }
  return [...groups.values()].sort((a, b) => b.last - a.last).slice(0, 20);
}

async function rest<T>(fetcher: Fetcher, token: string, url: string, body?: object): Promise<T> {
  const response = await fetcher(url, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const answer = (await response.json().catch(() => null)) as { success?: boolean; result?: T; errors?: { message: string }[] } | null;
  if (!response.ok || !answer?.success || !answer.result) {
    throw new Error(`Cloudflare answered ${response.status}: ${answer?.errors?.map((e) => e.message).join('; ') ?? ''}`);
  }
  return answer.result;
}
