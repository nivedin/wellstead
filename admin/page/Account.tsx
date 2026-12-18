import { useState } from 'react';

import type { AdminAccount } from '../../src/lib/admin-protocol';
import type { Usage } from '../worker/report';
import { BarChart, Tile } from './charts';
import { ago, bytes, day, grouped, initials } from './format';
import { dailyChart, PlanBadge } from './Overview';
import { Link } from './router';

const PROVIDERS = { apple: 'Apple', google: 'Google' } as const;
const STORES = { apple: 'App Store', google: 'Google Play' } as const;

export function AccountPage({ account, usage, now, onBlocked }: {
  account: AdminAccount;
  usage: Usage | null;
  now: number;
  onBlocked: (blocked: boolean) => Promise<boolean>;
}) {
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const blocked = account.aiBlockedAt !== null;
  const stats = account.stats;
  const series = usage?.accounts[account.id]?.days ?? usage?.days.map(() => 0) ?? [];
  const chart = usage ? dailyChart(usage.days.map((d, i) => ({ date: d.date, value: series[i] ?? 0 })), now) : { bars: [], ticks: [] };
  const total = series.reduce((sum, n) => sum + n, 0);
  const seen = ago(account.seenAt, now);
  const subline = [
    account.name ? account.email : '',
    account.providers.map((p) => PROVIDERS[p]).join(' and '),
    `joined ${day(account.createdAt, now)}`,
    account.seenAt === null ? 'never synced' : `synced ${seen === 'Just now' || seen === 'Yesterday' ? seen.toLowerCase() : seen}`,
  ].filter(Boolean);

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
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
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
                  ? `${STORES[account.plus.store]}${account.plus.sandbox ? ' sandbox' : ''} · ${account.plus.renews ? 'renews' : 'ends'} ${day(account.plus.activeUntil, now)}`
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
          </dl>
        </section>
      </div>
    </main>
  );
}
