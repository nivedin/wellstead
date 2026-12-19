import { useMemo, useState } from 'react';

import type { AdminAccount } from '../../src/lib/admin-protocol';
import type { Overview, Usage } from '../worker/report';
import { BarChart, Meter, Ranked, Segmented, Tile, type Bar, type Tick } from './charts';
import { Constellation, type Star } from './Constellation';
import { ago, bytes, clock, day, grouped, initials, short, startOfDay } from './format';
import { go, Link } from './router';
import { SortTh, useSort } from './sort';

type Range = '24h' | '7d' | '30d';
const RANGES: [Range, string][] = [
  ['24h', '24 hours'],
  ['7d', '7 days'],
  ['30d', '30 days'],
];
const DAY = 86_400_000;
const PROVIDERS = { apple: 'Apple', google: 'Google' } as const;
/** What the Workers Paid plan includes each month, for the Durable Objects that hold everyone's data. */
const INCLUDED = { rowsWritten: 50e6, rowsRead: 25e9, requests: 1e6, storedBytes: 5e9 };

export function OverviewPage({ overview }: { overview: Overview }) {
  const { accounts, usage, now } = overview;
  const [range, setRange] = useState<Range>('30d');
  const written = useMemo(() => writtenBy(usage, range), [usage, range]);
  const month = useMemo(() => writtenBy(usage, '30d'), [usage]);
  const today = startOfDay(now);
  const stars = useMemo<Star[]>(
    () =>
      accounts.map((a) => ({
        id: a.id,
        name: a.name || a.email,
        joined: a.createdAt,
        provider: a.providers[0] ?? null,
        plus: a.plus !== null && !a.plus.sandbox,
        rows: month.get(a.id) ?? 0,
        recent: a.seenAt !== null && now - a.seenAt < DAY,
      })),
    [accounts, month, now],
  );
  const chart = useMemo(() => rowsChart(usage, range, now), [usage, range, now]);
  const total = chart.bars.reduce((sum, bar) => sum + bar.value, 0);
  const writers = accounts
    .filter((a) => (written.get(a.id) ?? 0) > 0)
    .sort((a, b) => (written.get(b.id) ?? 0) - (written.get(a.id) ?? 0))
    .slice(0, 6);
  const plan = usage?.plan.durableObjects ?? null;

  return (
    <main className="page">
      <header className="top">
        <div className="brand">
          <b>Wellstead</b>
          <span>Admin</span>
        </div>
        <span className="muted small">Updated {clock(now)} UTC</span>
      </header>

      <section className="card plan" aria-label="Plan">
        <div className="card-head">
          <h2 className="plan-title">{usage ? `Plan · since ${day(Date.parse(usage.plan.since), now)}` : 'Plan'}</h2>
          <Link to="/cloudflare" className="more">
            Cloudflare
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </Link>
        </div>
        <div className="meters">
          <Meter label="Rows written" used={plan?.rowsWritten ?? null} included={INCLUDED.rowsWritten} text={short} />
          <Meter label="Rows read" used={plan?.rowsRead ?? null} included={INCLUDED.rowsRead} text={short} />
          <Meter label="Requests" used={plan?.requests ?? null} included={INCLUDED.requests} text={short} />
          <Meter label="Storage" used={plan?.storedBytes ?? null} included={INCLUDED.storedBytes} text={bytes} />
        </div>
      </section>

      <Constellation
        stars={stars}
        now={now}
        joinedToday={accounts.filter((a) => a.createdAt >= today).length}
        onOpen={(id) => go(`/accounts/${encodeURIComponent(id)}`)}
      />

      <div className="tiles">
        <Tile
          label="Active today"
          value={grouped(accounts.filter((a) => a.seenAt !== null && a.seenAt >= today).length)}
        />
        <Tile label="Requests today" value={usage ? grouped(usage.today.requests) : '—'} />
        <Tile label="Plus" value={grouped(accounts.filter((a) => a.plus !== null && !a.plus.sandbox).length)} />
        <Tile label="Errors today" value={usage ? grouped(usage.today.errors) : '—'} />
      </div>

      <Segmented label="Range" options={RANGES} value={range} onChange={setRange} />

      <div className="row">
        <section className="card chart-card wide">
          <div className="card-head">
            <h2>Rows written</h2>
            <span>{usage ? grouped(total) : '—'}</span>
          </div>
          <BarChart
            bars={chart.bars}
            ticks={chart.ticks}
            label={`Rows written, ${RANGES.find(([r]) => r === range)?.[1]}`}
          />
        </section>
        <section className="card writers narrow">
          <h2>Top writers</h2>
          {writers.length > 0 ? (
            <Ranked
              items={writers.map((a) => ({
                key: a.id,
                label: (
                  <Link to={`/accounts/${encodeURIComponent(a.id)}`} className="ranked-name">
                    {a.name || a.email}
                  </Link>
                ),
                value: written.get(a.id) ?? 0,
              }))}
            />
          ) : (
            <p className="muted">{usage ? 'No rows written' : '—'}</p>
          )}
        </section>
      </div>

      <AccountsTable accounts={accounts} written={usage ? written : null} now={now} />
    </main>
  );
}

function AccountsTable({
  accounts,
  written,
  now,
}: {
  accounts: AdminAccount[];
  written: Map<string, number> | null;
  now: number;
}) {
  const [query, setQuery] = useState('');
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    return accounts
      .filter((a) => !q || a.name.toLowerCase().includes(q) || a.email.toLowerCase().includes(q))
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [accounts, query]);
  const keys = useMemo(
    () => ({
      account: (a: AdminAccount) => a.name || a.email,
      signIn: (a: AdminAccount) => a.providers.map((p) => PROVIDERS[p]).join(' '),
      joined: (a: AdminAccount) => a.createdAt,
      synced: (a: AdminAccount) => a.seenAt,
      workouts: (a: AdminAccount) => a.stats?.summary.workouts ?? null,
      written: (a: AdminAccount) => (written ? (written.get(a.id) ?? 0) : null),
      plan: (a: AdminAccount) => (a.plus ? (a.plus.sandbox ? 'Sandbox' : 'Plus') : 'Free'),
    }),
    [written],
  );
  const { sorted: rows, sort, by } = useSort(found, keys, { key: 'written', desc: true });
  return (
    <section className="card accounts" aria-label="Accounts">
      <div className="accounts-head">
        <h2>Accounts</h2>
        <label className="search">
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input type="search" aria-label="Search accounts" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>
      <div className="table-scroll">
        <table className="list">
          <thead>
            <tr>
              <SortTh column="account" sort={sort} by={by} style={{ width: '28%' }}>
                Account
              </SortTh>
              <SortTh column="signIn" sort={sort} by={by} style={{ width: '15%' }}>
                Sign-in
              </SortTh>
              <SortTh column="joined" sort={sort} by={by} style={{ width: '10%' }}>
                Joined
              </SortTh>
              <SortTh column="synced" sort={sort} by={by} style={{ width: '12%' }}>
                Last sync
              </SortTh>
              <SortTh column="workouts" sort={sort} by={by} num style={{ width: '10%' }}>
                Workouts
              </SortTh>
              <SortTh column="written" sort={sort} by={by} num style={{ width: '14%' }}>
                Rows written
              </SortTh>
              <SortTh column="plan" sort={sort} by={by} style={{ width: '11%' }}>
                Plan
              </SortTh>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => {
              const to = `/accounts/${encodeURIComponent(a.id)}`;
              return (
                <tr key={a.id} onClick={() => go(to)}>
                  <th scope="row">
                    <Link to={to} className="who">
                      <span className="avatar">{initials(a.name, a.email)}</span>
                      <span className="who-text">
                        <b>{a.name || a.email}</b>
                        {a.name && <span>{a.email}</span>}
                      </span>
                    </Link>
                  </th>
                  <td>
                    {a.providers.map((p) => (
                      <span key={p} className="provider">
                        <i className={`dot ${p}`} />
                        {PROVIDERS[p]}
                      </span>
                    ))}
                  </td>
                  <td className="muted">{day(a.createdAt, now)}</td>
                  <td className="muted">{ago(a.seenAt, now)}</td>
                  <td className="num">{a.stats ? grouped(a.stats.summary.workouts) : '—'}</td>
                  <td className="num">{written ? grouped(written.get(a.id) ?? 0) : '—'}</td>
                  <td>
                    <PlanBadge plus={a.plus} />
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="muted">
                  {query ? 'No match' : 'No accounts'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function PlanBadge({ plus }: { plus: AdminAccount['plus'] }) {
  if (!plus) return <span className="muted">Free</span>;
  return plus.sandbox ? <span className="chip quiet">Sandbox</span> : <span className="chip">Plus</span>;
}

/** Rows each account wrote in the range, by its id. */
function writtenBy(usage: Usage | null, range: Range): Map<string, number> {
  const rows = new Map<string, number>();
  if (!usage) return rows;
  for (const [id, account] of Object.entries(usage.accounts)) {
    const days = range === '7d' ? account.days.slice(-7) : account.days;
    rows.set(id, range === '24h' ? account.past24h : days.reduce((sum, n) => sum + n, 0));
  }
  return rows;
}

function rowsChart(usage: Usage | null, range: Range, now: number): { bars: Bar[]; ticks: Tick[] } {
  if (!usage) return { bars: [], ticks: [] };
  if (range === '24h') {
    return {
      bars: usage.hours.map((h) => ({ value: h.rowsWritten, when: `${day(h.at, now)}, ${clock(h.at)}` })),
      ticks: hourTicks(usage.hours.map((h) => h.at)),
    };
  }
  const days = range === '7d' ? usage.days.slice(-7) : usage.days;
  return dailyChart(
    days.map((d) => ({ date: d.date, value: d.rowsWritten })),
    now,
  );
}

export function dailyChart(days: { date: string; value: number }[], now: number): { bars: Bar[]; ticks: Tick[] } {
  const when = (date: string) => day(Date.parse(date), now);
  const n = days.length;
  // A week has room for every day; a month gets its ends and the first of a month between.
  const marks =
    n <= 7
      ? days.map((_, i) => i)
      : [0, ...days.flatMap((d, i) => (d.date.endsWith('-01') && i >= 3 && i <= n - 4 ? [i] : [])), n - 1];
  return {
    bars: days.map((d) => ({ value: d.value, when: when(d.date) })),
    ticks: n ? marks.map((i) => ({ at: i, text: when(days[i].date) })) : [],
  };
}

export function hourTicks(hours: number[]): Tick[] {
  const n = hours.length;
  const marks = [
    0,
    ...hours.flatMap((at, i) => (new Date(at).getUTCHours() % 6 === 0 && i >= 2 && i <= n - 3 ? [i] : [])),
    n - 1,
  ];
  return marks.map((i) => ({ at: i, text: clock(hours[i]) }));
}
