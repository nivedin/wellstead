import { useEffect, useState } from 'react';

import type { Overview } from '../worker/report';
import { AccountPage } from './Account';
import { CloudflarePage } from './Cloudflare';
import { OverviewPage } from './Overview';
import { Link, usePath } from './router';

export function App() {
  const path = usePath();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/overview', { headers: { accept: 'application/json' } })
      .then(async (response) => {
        if (!response.ok) throw new Error(`${response.status} ${response.statusText}`.trim());
        setOverview((await response.json()) as Overview);
      })
      .catch((error: Error) => setFailure(error.message));
  }, []);

  /** Shows the change at once, and takes it back if the server didn't keep it. */
  const setBlocked = async (id: string, blocked: boolean): Promise<boolean> => {
    const before = overview?.accounts.find((a) => a.id === id)?.aiBlockedAt ?? null;
    const show = (at: number | null) =>
      setOverview((current) => current && { ...current, accounts: current.accounts.map((a) => (a.id === id ? { ...a, aiBlockedAt: at } : a)) });
    show(blocked ? (before ?? Date.now()) : null);
    const saved = await fetch(`/api/accounts/${encodeURIComponent(id)}/ai-blocked`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ blocked }),
    }).then(
      (response) => response.ok,
      () => false,
    );
    if (!saved) show(before);
    return saved;
  };

  if (failure) {
    return (
      <main className="page">
        <p className="failure">Couldn't load: {failure}</p>
      </main>
    );
  }
  if (!overview) return <Loading />;

  if (/^\/cloudflare\/?$/.test(path)) return <CloudflarePage plan={overview.usage?.plan ?? null} now={overview.now} />;

  const opened = /^\/accounts\/([^/]+)\/?$/.exec(path);
  if (opened) {
    const account = overview.accounts.find((a) => a.id === decodeURIComponent(opened[1]));
    if (!account) {
      return (
        <main className="page">
          <Link to="/" className="back">
            Overview
          </Link>
          <p className="failure">No such account</p>
        </main>
      );
    }
    return (
      <AccountPage
        key={account.id}
        account={account}
        usage={overview.usage}
        now={overview.now}
        onBlocked={(blocked) => setBlocked(account.id, blocked)}
      />
    );
  }
  return <OverviewPage overview={overview} />;
}

/** The overview's shape, empty, while it loads. */
function Loading() {
  return (
    <main className="page" aria-busy="true">
      <div className="ghost" style={{ height: 31 }} />
      <div className="ghost" style={{ height: 104 }} />
      <div className="ghost hero-ghost" style={{ height: 480 }} />
      <div className="ghost" style={{ height: 88 }} />
    </main>
  );
}
