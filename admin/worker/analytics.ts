import type { Plan, Usage } from './report';

/** Worker secrets for reading Cloudflare's numbers: the account's id, and a token that can only read. Nothing is read while either is missing. */
export type CloudflareSecrets = { CF_ACCOUNT_ID?: string; CF_API_TOKEN?: string };

type Fetcher = typeof fetch;
type Sum<K extends string> = { sum: Record<K, number> };
type By<D, K extends string> = { dimensions: D } & Sum<K>;

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** What the plan has used since it renewed. Account-wide, as Cloudflare counts it. */
const PLAN = `
      planWorkers: workersInvocationsAdaptive(limit: 1, filter: { date_geq: $planFrom }) { sum { requests cpuTimeUs } }
      planCalls: durableObjectsInvocationsAdaptiveGroups(limit: 1, filter: { date_geq: $planFrom }) { sum { requests } }
      planObjects: durableObjectsPeriodicGroups(limit: 1, filter: { date_geq: $planFrom }) { sum { duration rowsRead rowsWritten } }
      planD1: d1AnalyticsAdaptiveGroups(limit: 1, filter: { date_geq: $planFrom }) { sum { rowsRead rowsWritten } }
      objectStorage: durableObjectsSqlStorageGroups(limit: 50, filter: { date_geq: $since }, orderBy: [date_DESC]) { dimensions { date namespaceId } max { storedBytes } }
      d1Storage: d1StorageAdaptiveGroups(limit: 50, filter: { date_geq: $since }, orderBy: [date_DESC]) { dimensions { date databaseId } max { databaseSizeBytes } }`;

const USAGE = `query ($account: String!, $since: Date!, $hourFrom: Time!, $planFrom: Date!, $today: Date!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      days: durableObjectsPeriodicGroups(limit: 100, filter: { date_geq: $since }) { dimensions { date } sum { rowsWritten } }
      hours: durableObjectsPeriodicGroups(limit: 100, filter: { datetimeHour_geq: $hourFrom }) { dimensions { datetimeHour } sum { rowsWritten } }
      accountDays: durableObjectsPeriodicGroups(limit: 10000, filter: { date_geq: $since }) { dimensions { date name } sum { rowsWritten } }
      accountHours: durableObjectsPeriodicGroups(limit: 10000, filter: { datetimeHour_geq: $hourFrom }) { dimensions { name } sum { rowsWritten } }
      today: workersInvocationsAdaptive(limit: 1, filter: { date_geq: $today, scriptName: "dailygoals-api" }) { sum { requests errors } }${PLAN}
    }
  }
}`;

export type PlanData = {
  planWorkers: Sum<'requests' | 'cpuTimeUs'>[];
  planCalls: Sum<'requests'>[];
  planObjects: Sum<'duration' | 'rowsRead' | 'rowsWritten'>[];
  planD1: Sum<'rowsRead' | 'rowsWritten'>[];
  objectStorage: { dimensions: { date: string }; max: { storedBytes: number } }[];
  d1Storage: { dimensions: { date: string }; max: { databaseSizeBytes: number } }[];
};

export type UsageData = PlanData & {
  days: By<{ date: string }, 'rowsWritten'>[];
  hours: By<{ datetimeHour: string }, 'rowsWritten'>[];
  accountDays: By<{ date: string; name: string | null }, 'rowsWritten'>[];
  accountHours: By<{ name: string | null }, 'rowsWritten'>[];
  today: Sum<'requests' | 'errors'>[];
};

export type Period = { since: string; renews: string };

/** Null while the secrets aren't set. Throws when Cloudflare doesn't answer. */
export async function readUsage(
  secrets: CloudflareSecrets,
  billingDay: number,
  now: number,
  fetcher: Fetcher = fetch,
): Promise<Usage | null> {
  const { CF_ACCOUNT_ID: account, CF_API_TOKEN: token } = secrets;
  if (!account || !token) return null;
  const period = planPeriod(billingDay, now);
  const dates = lastDays(now, 30);
  const variables = {
    account,
    since: dates[0],
    hourFrom: new Date(lastHours(now, 24)[0]).toISOString().replace('.000Z', 'Z'),
    planFrom: period.since,
    today: dates[dates.length - 1],
  };
  return shapeUsage(await graphql<UsageData>(token, USAGE, variables, fetcher), now, period);
}

export function shapeUsage(data: UsageData, now: number, period: Period): Usage {
  const dates = lastDays(now, 30);
  const day = new Map(dates.map((date, i) => [date, i]));
  const starts = lastHours(now, 24);
  const hour = new Map(starts.map((at, i) => [at, i]));
  const days = dates.map((date) => ({ date, rowsWritten: 0 }));
  for (const g of data.days) {
    const i = day.get(g.dimensions.date);
    if (i !== undefined) days[i].rowsWritten += g.sum.rowsWritten;
  }
  const hours = starts.map((at) => ({ at, rowsWritten: 0 }));
  for (const g of data.hours) {
    const i = hour.get(Date.parse(g.dimensions.datetimeHour));
    if (i !== undefined) hours[i].rowsWritten += g.sum.rowsWritten;
  }
  const accounts: Usage['accounts'] = {};
  const of = (name: string) => (accounts[name] ??= { days: dates.map(() => 0), past24h: 0 });
  for (const g of data.accountDays) {
    const i = day.get(g.dimensions.date);
    if (g.dimensions.name && i !== undefined) of(g.dimensions.name).days[i] += g.sum.rowsWritten;
  }
  for (const g of data.accountHours) if (g.dimensions.name) of(g.dimensions.name).past24h += g.sum.rowsWritten;
  const today = data.today[0]?.sum;
  return {
    plan: shapePlan(data, period),
    today: { requests: today?.requests ?? 0, errors: today?.errors ?? 0 },
    days,
    hours,
    accounts,
  };
}

export function shapePlan(data: PlanData, period: Period): Plan {
  const workers = data.planWorkers[0]?.sum;
  const calls = data.planCalls[0]?.sum;
  const objects = data.planObjects[0]?.sum;
  const d1 = data.planD1[0]?.sum;
  return {
    ...period,
    workers: { requests: workers?.requests ?? 0, cpuMs: (workers?.cpuTimeUs ?? 0) / 1000 },
    durableObjects: {
      requests: calls?.requests ?? 0,
      gbSeconds: objects?.duration ?? 0,
      rowsRead: objects?.rowsRead ?? 0,
      rowsWritten: objects?.rowsWritten ?? 0,
      storedBytes: latest(data.objectStorage.map((g) => [g.dimensions.date, g.max.storedBytes])),
    },
    d1: {
      rowsRead: d1?.rowsRead ?? 0,
      rowsWritten: d1?.rowsWritten ?? 0,
      storedBytes: latest(data.d1Storage.map((g) => [g.dimensions.date, g.max.databaseSizeBytes])),
    },
  };
}

/** Storage is sampled once a day: the latest day's, across every namespace or database. */
function latest(rows: [string, number][]): number {
  const last = rows.reduce((top, [date]) => (date > top ? date : top), '');
  return rows.filter(([date]) => date === last).reduce((total, [, bytes]) => total + bytes, 0);
}

/** The plan renews on its billing day each month, or the month's last day when the month is shorter. */
export function planPeriod(billingDay: number, now: number): Period {
  const today = new Date(now);
  const on = (year: number, month: number) =>
    new Date(Date.UTC(year, month, Math.min(billingDay, new Date(Date.UTC(year, month + 1, 0)).getUTCDate())));
  let since = on(today.getUTCFullYear(), today.getUTCMonth());
  if (since.getTime() > now) since = on(today.getUTCFullYear(), today.getUTCMonth() - 1);
  const renews = on(since.getUTCFullYear(), since.getUTCMonth() + 1);
  return { since: since.toISOString().slice(0, 10), renews: renews.toISOString().slice(0, 10) };
}

/** The last `count` days in UTC, oldest first, today last. */
export function lastDays(now: number, count: number): string[] {
  const today = now - (now % DAY);
  return Array.from({ length: count }, (_, i) => new Date(today - (count - 1 - i) * DAY).toISOString().slice(0, 10));
}

/** The start of each of the last `count` hours, oldest first, this hour last. */
export function lastHours(now: number, count: number): number[] {
  const hour = now - (now % HOUR);
  return Array.from({ length: count }, (_, i) => hour - (count - 1 - i) * HOUR);
}

export async function graphql<T>(token: string, query: string, variables: object, fetcher: Fetcher): Promise<T> {
  const response = await fetcher('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await response.json().catch(() => null)) as {
    data?: { viewer?: { accounts?: T[] } } | null;
    errors?: { message: string }[] | null;
  } | null;
  const account = body?.data?.viewer?.accounts?.[0];
  if (!response.ok || body?.errors?.length || !account) {
    const why = body?.errors?.map((e) => e.message).join('; ') || (account ? '' : 'no account');
    throw new Error(`Cloudflare analytics answered ${response.status}: ${why}`);
  }
  return account;
}
