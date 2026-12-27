import { useEffect, useState } from 'react';

import type { AdminAccount, AdminAccountDetail, AiKind } from '../../src/lib/admin-protocol';
import { FOREVER } from '../../src/lib/plus-protocol';
import type { Usage } from '../worker/report';
import { BarChart, Ranked, Tile } from './charts';
import { ago, bytes, clock, day, grouped, initials } from './format';
import { dailyChart, PlanBadge } from './Overview';
import { Link } from './router';

const PROVIDERS = { apple: 'Apple', google: 'Google' } as const;
const STORES = { apple: 'App Store', google: 'Google Play' } as const;
const KINDS: Record<AiKind, string> = {
  review: 'Weekly Review',
  program: 'Build My Program',
  paste: 'Paste a Program',
  photo: 'From a Photo',
  workout: 'AI Review',
};
const REASONS = { offensive: 'Offensive', unsafe: 'Unsafe', other: 'Other' } as const;
/** What each synced table holds, as a person would say it. */
const TABLES: Record<string, string> = {
  workout_set: 'Sets',
  water: 'Drinks',
  exercise: 'Exercises',
  workout_exercise: 'Workout exercises',
  workout: 'Workouts',
  template_set: 'Template sets',
  template_exercise: 'Template exercises',
  body_weight: 'Weigh-ins',
  template: 'Templates',
  template_folder: 'Folders',
  schedule: 'Schedule',
  setting: 'Settings',
};

export function AccountPage({
  account,
  usage,
  now,
  onBlocked,
}: {
  account: AdminAccount;
  usage: Usage | null;
  now: number;
  onBlocked: (blocked: boolean) => Promise<boolean>;
}) {
  const [detail, setDetail] = useState<AdminAccountDetail | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const blocked = account.aiBlockedAt !== null;
  const stats = account.stats;
  const series = usage?.accounts[account.id]?.days ?? usage?.days.map(() => 0) ?? [];
  const chart = usage
    ? dailyChart(
        usage.days.map((d, i) => ({ date: d.date, value: series[i] ?? 0 })),
        now,
      )
    : { bars: [], ticks: [] };
  const total = series.reduce((sum, n) => sum + n, 0);
  const seen = ago(account.seenAt, now);
  const subline = [
    account.name ? account.email : '',
    account.providers.map((p) => PROVIDERS[p]).join(' and '),
    `joined ${day(account.createdAt, now)}`,
    account.seenAt === null
      ? 'never synced'
      : `synced ${seen === 'Just now' || seen === 'Yesterday' ? seen.toLowerCase() : seen}`,
  ].filter(Boolean);

  useEffect(() => {
    let current = true;
    fetch(`/api/accounts/${encodeURIComponent(account.id)}`, { headers: { accept: 'application/json' } })
      .then((response) => (response.ok ? (response.json() as Promise<AdminAccountDetail>) : null))
      .then((body) => current && setDetail(body))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [account.id]);

  const toggle = async () => {
    setSaving(true);
    setFailed(false);
    const saved = await onBlocked(!blocked);
    setSaving(false);
    setFailed(!saved);
  };

  return (
    <main className="page">
      <Link to="/" className="back">
        <svg
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round">
          <path d="M15 6l-6 6 6 6" />
        </svg>
        Overview
      </Link>

      <header className="account-head">
        <div className="account-who">
          <span className="avatar big">{initials(account.name, account.email)}</span>
          <div className="account-text">
            <div className="account-name">
              <h1>{account.name || account.email}</h1>
              {account.plus && <PlanBadge plus={account.plus} />}
              {blocked && <span className="chip quiet">AI blocked</span>}
            </div>
            <span className="muted">{subline.join(' · ')}</span>
          </div>
        </div>
        <div className="account-actions">
          {failed && <span className="failure small">Not saved</span>}
          <button type="button" className="button" disabled={saving} onClick={toggle}>
            {blocked ? 'Unblock AI' : 'Block AI'}
          </button>
        </div>
      </header>

      <div className="tiles">
        <Tile label="Workouts" value={stats ? grouped(stats.summary.workouts) : '—'} />
        <Tile label="Templates" value={stats ? grouped(stats.summary.templates) : '—'} />
        <Tile label="Weigh-ins" value={stats ? grouped(stats.summary.weigh_ins) : '—'} />
        <Tile label="Drinks" value={stats ? grouped(stats.summary.drinks) : '—'} />
      </div>

      <div className="row">
        <section className="card chart-card wide">
          <div className="card-head">
            <h2>Rows written</h2>
            <span>{usage ? `${grouped(total)} · 30 days` : '—'}</span>
          </div>
          <BarChart bars={chart.bars} ticks={chart.ticks} label="Rows written by this account, 30 days" />
        </section>
        <section className="card narrow details-card">
          <dl className="details">
            <div>
              <dt>Plus</dt>
              <dd>
                {account.plus
                  ? `${STORES[account.plus.store]}${account.plus.sandbox ? ' sandbox' : ''} · ${lasts(account.plus, now)}`
                  : 'Free'}
              </dd>
            </div>
            <div>
              <dt>AI requests</dt>
              <dd className="num">{grouped(account.aiThisMonth)} this month</dd>
            </div>
            <div>
              <dt>AI reports</dt>
              <dd className="num">{grouped(account.aiReports)}</dd>
            </div>
            <div>
              <dt>Sessions</dt>
              <dd className="num">{grouped(account.sessions)}</dd>
            </div>
            <div>
              <dt>Rows stored</dt>
              <dd className="num">{stats ? grouped(stats.rows) : '—'}</dd>
            </div>
            <div>
              <dt>Storage</dt>
              <dd className="num">{stats ? bytes(stats.bytes) : '—'}</dd>
            </div>
            <div>
              <dt>ID</dt>
              <dd className="mono">{account.id}</dd>
            </div>
            {detail?.revenueCatId && (
              <div>
                <dt>RevenueCat</dt>
                <dd className="mono">{detail.revenueCatId}</dd>
              </div>
            )}
          </dl>
        </section>
      </div>
      <div className="row">
        <section className="card writers wide stored">
          <div className="card-head">
            <h2>Stored</h2>
            <span>{stats ? `${grouped(stats.rows)} rows · ${bytes(stats.bytes)}` : '—'}</span>
          </div>
          {detail?.tables ? (
            <Ranked
              items={Object.entries(detail.tables)
                .filter(([, n]) => n > 0)
                .sort((a, b) => b[1] - a[1])
                .map(([table, n]) => ({
                  key: table,
                  label: <span className="ranked-name">{TABLES[table] ?? table}</span>,
                  value: n,
                }))}
            />
          ) : (
            <p className="muted">—</p>
          )}
        </section>
        <section className="card narrow details-card">
          <div className="card-head detail-head">
            <h2>Sessions</h2>
            <span>{detail ? grouped(detail.sessions.length) : '—'}</span>
          </div>
          <dl className="details">
            {detail?.sessions.map((session, i) => (
              <div key={i}>
                <dt>Signed in {day(session.createdAt, now)}</dt>
                <dd>used {usedAgo(session.usedAt, now)}</dd>
              </div>
            ))}
            {detail && detail.sessions.length === 0 && (
              <div>
                <dt>None</dt>
              </div>
            )}
          </dl>
        </section>
      </div>

      <div className="row">
        <section className="card details-card third wider">
          <div className="card-head detail-head">
            <h2>Sign-in</h2>
          </div>
          <div className="table-scroll">
            <table className="list static small-table signin-table">
              <thead>
                <tr>
                  <th scope="col">How</th>
                  <th scope="col">Email</th>
                  <th scope="col" className="num">
                    Added
                  </th>
                </tr>
              </thead>
              <tbody>
                {detail?.identities.map((identity) => (
                  <tr key={identity.provider}>
                    <td className="strong">{PROVIDERS[identity.provider]}</td>
                    <td className="muted wrap">{identity.email || '—'}</td>
                    <td className="num">{day(identity.createdAt, now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card details-card third wider">
          <div className="card-head detail-head">
            <h2>Plus</h2>
          </div>
          <div className="table-scroll">
            <table className="list static small-table plus-table">
              <thead>
                <tr>
                  <th scope="col">Store</th>
                  <th scope="col">Plan</th>
                  <th scope="col">Until</th>
                  <th scope="col" className="num">
                    Checked
                  </th>
                </tr>
              </thead>
              <tbody>
                {detail?.subscriptions.map((s, i) => (
                  <tr key={i}>
                    <td className="strong">
                      {STORES[s.store]}
                      {s.sandbox ? ' sandbox' : ''}
                    </td>
                    <td className="muted">{plan(s.productId)}</td>
                    <td className="muted wrap">{capital(lasts(s, now))}</td>
                    <td className="num">{usedAgo(s.checkedAt, now)}</td>
                  </tr>
                ))}
                {detail && detail.subscriptions.length === 0 && (
                  <tr>
                    <td colSpan={4} className="muted">
                      Never
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card details-card third narrower">
          <div className="card-head detail-head">
            <h2>AI</h2>
            <span>{detail?.lastAiAt ? `last ${day(detail.lastAiAt, now)}, ${clock(detail.lastAiAt)}` : ''}</span>
          </div>
          <table className="list static small-table">
            <thead>
              <tr>
                <th scope="col">Kind</th>
                <th scope="col" className="num">
                  This month
                </th>
                <th scope="col" className="num">
                  All time
                </th>
              </tr>
            </thead>
            <tbody>
              {detail?.ai.map((k) => (
                <tr key={k.kind}>
                  <td className="strong">{KINDS[k.kind]}</td>
                  <td className="num">{grouped(k.thisMonth)}</td>
                  <td className="num">{grouped(k.allTime)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <section className="card details-card reports">
        <div className="card-head detail-head">
          <h2>Reported answers</h2>
          <span>{detail ? grouped(detail.reports.length) : '—'}</span>
        </div>
        {detail?.reports.map((report, i) => (
          <article key={i} className="report">
            <div className="report-head">
              <span className="chip">{REASONS[report.reason]}</span>
              <span className="strong">{KINDS[report.kind]}</span>
              <span className="muted">{`${day(report.createdAt, now)}, ${clock(report.createdAt)}`}</span>
            </div>
            <p className="report-answer">{report.answer}</p>
          </article>
        ))}
        {detail && detail.reports.length === 0 && <p className="muted report-none">None</p>}
      </section>
    </main>
  );
}

/** 2 h ago, Yesterday, Dec 9: in lower case where it follows a word. */
function usedAgo(at: number, now: number): string {
  const text = ago(at, now);
  return text === 'Just now' || text === 'Yesterday' ? text.toLowerCase() : text;
}

/** How long a purchase gives Plus: for good with Lifetime, until it renews or ends, or no longer once refunded. */
function lasts({ activeUntil, renews }: { activeUntil: number; renews: boolean }, now: number): string {
  if (activeUntil === 0) return 'refunded';
  if (activeUntil === FOREVER) return 'lifetime';
  return `${activeUntil < now ? 'ended' : renews ? 'renews' : 'ends'} ${day(activeUntil, now)}`;
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Lifetime, Monthly or Yearly, from the store's product id. */
function plan(productId: string): string {
  if (/lifetime/i.test(productId)) return 'Lifetime';
  if (/year|annual/i.test(productId)) return 'Yearly';
  if (/month/i.test(productId)) return 'Monthly';
  return productId;
}
