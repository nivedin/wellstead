import { useEffect, useState } from 'react';

import type { CloudflareReport, Range, Spread } from '../worker/cloudflare';
import type { Plan } from '../worker/report';
import { BarChart, Meter, Ranked, Segmented, Tile, type Bar, type Tick } from './charts';
import { bytes, clock, day, grouped, ms, seconds, short } from './format';
import { dailyChart, hourTicks } from './Overview';
import { Link } from './router';

const RANGES: [Range, string][] = [
  ['24h', '24 hours'],
  ['7d', '7 days'],
  ['30d', '30 days'],
];

const STATUS: Record<number, string> = {
  200: 'OK',
  201: 'Created',
  204: 'No content',
  400: 'Bad request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not found',
  409: 'Conflict',
  413: 'Too large',
  429: 'Too many',
  500: 'Server error',
  502: 'Bad gateway',
  503: 'Unavailable',
  507: 'Account full',
};

export function CloudflarePage({ plan, now }: { plan: Plan | null; now: number }) {
  const [range, setRange] = useState<Range>('30d');
  const [report, setReport] = useState<CloudflareReport | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setFailure(null);
    fetch(`/api/cloudflare?range=${range}`, { headers: { accept: 'application/json' } })
      .then(async (response) => {
        if (!response.ok) throw new Error(`${response.status} ${response.statusText}`.trim());
        const body = (await response.json()) as CloudflareReport;
        if (current) setReport(body);
      })
      .catch((error: Error) => current && setFailure(error.message));
    return () => {
      current = false;
    };
  }, [range]);

  const m = report?.metrics ?? null;
  const chart = (values: number[] | undefined) => (report && values ? bars(report, values) : { bars: [], ticks: [] });
  const total = (values: number[] | undefined) => (values ? grouped(values.reduce((a, b) => a + b, 0)) : '—');
  const rangeName = RANGES.find(([r]) => r === range)?.[1] ?? '';

  return (
    <main className="page">
      <Link to="/" className="back">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 6l-6 6 6 6" />
        </svg>
        Overview
      </Link>

      <header className="account-head">
        <h1 className="page-title">Cloudflare</h1>
        <Segmented label="Range" options={RANGES} value={range} onChange={setRange} />
      </header>

      {failure && <p className="failure">Couldn't load: {failure}</p>}

      <PlanCard plan={plan} now={now} />

      <SectionHead title="API Worker" note="dailygoals-api" />
      <div className="tiles">
        <Tile label="Requests" value={m ? grouped(m.api.requests) : '—'} />
        <Tile label="Errors" value={m ? grouped(m.api.errors) : '—'} />
        <SpreadTile label="CPU time" spread={m?.api.cpu} />
        <SpreadTile label="Response time" spread={m?.api.response} />
        <Tile label="Website" value={m ? grouped(m.api.website) : '—'} />
      </div>

      <div className="row">
        <section className="card chart-card wide">
          <div className="card-head">
            <h2>Requests</h2>
            <span>{m ? grouped(m.api.requests) : '—'}</span>
          </div>
          <BarChart {...chart(m?.api.requestsBy)} label={`Requests, ${rangeName}`} unit="requests" height={200} />
        </section>
        <section className="card writers narrow">
          <h2>Responses</h2>
          {m && m.api.statuses.length > 0 ? (
            <Ranked
              items={m.api.statuses.map((s) => ({
                key: String(s.code),
                label: (
                  <span className="ranked-name">
                    <span className="strong num-inline">{s.code}</span> <span className="muted">{STATUS[s.code] ?? ''}</span>
                  </span>
                ),
                value: s.requests,
              }))}
            />
          ) : (
            <p className="muted">{m ? 'None' : '—'}</p>
          )}
        </section>
      </div>

      <div className="row">
        <section className="card accounts half">
          <div className="accounts-head">
            <h2>Calls out</h2>
          </div>
          <div className="table-scroll">
          <table className="list static fit">
            <thead>
              <tr>
                <th scope="col" style={{ width: '52%' }}>Host</th>
                <th scope="col" className="num" style={{ width: '16%' }}>Calls</th>
                <th scope="col" className="num" style={{ width: '16%' }}>Median</th>
                <th scope="col" className="num" style={{ width: '16%' }}>p99</th>
              </tr>
            </thead>
            <tbody>
              {m?.api.hosts.map((h) => (
                <tr key={h.host}>
                  <td className="strong">{h.host}</td>
                  <td className="num">{grouped(h.calls)}</td>
                  <td className="num muted">{h.median === null ? '—' : ms(h.median)}</td>
                  <td className="num muted">{h.p99 === null ? '—' : ms(h.p99)}</td>
                </tr>
              ))}
              {(!m || m.api.hosts.length === 0) && <EmptyRow span={4} text={m ? 'None' : '—'} />}
            </tbody>
          </table>
          </div>
        </section>

        <section className="card accounts half">
          <div className="accounts-head">
            <h2>Deploys</h2>
          </div>
          <div className="table-scroll">
          <table className="list static fit">
            <thead>
              <tr>
                <th scope="col" style={{ width: '26%' }}>When</th>
                <th scope="col" style={{ width: '12%' }}>Version</th>
                <th scope="col" style={{ width: '44%' }}>Change</th>
                <th scope="col" className="num" style={{ width: '18%' }}>Requests</th>
              </tr>
            </thead>
            <tbody>
              {report?.deploys?.map((d) => (
                <tr key={d.version}>
                  <td className="muted">{`${day(d.at, now)}, ${clock(d.at)}`}</td>
                  <td className="num-inline">{d.version}</td>
                  <td className={d.change === 'Deploy' || d.change === 'Secret changed' ? 'muted' : 'strong'} title={d.change}>
                    {d.change}
                  </td>
                  <td className="num">{grouped(d.requests)}</td>
                </tr>
              ))}
              {!report?.deploys?.length && <EmptyRow span={4} text={report?.deploys ? 'None' : '—'} />}
            </tbody>
          </table>
          </div>
        </section>
      </div>

      <SectionHead title="Durable Objects" note="UserData, one per account" />
      <div className="tiles">
        <Tile label="Calls" value={m ? grouped(m.objects.calls) : '—'} />
        <Tile label="Errors" value={m ? grouped(m.objects.errors) : '—'} />
        <SpreadTile label="Response time" spread={m?.objects.response} />
        <SpreadTile label="CPU time" spread={m?.objects.cpu} />
        <Tile label="Active time" value={m ? seconds(m.objects.activeSeconds) : '—'} note={m ? `${gbs(m.objects.gbSeconds)} billed` : undefined} />
        <Tile label="Peak memory" value={m ? bytes(m.objects.peakMemory) : '—'} />
      </div>

      <div className="row">
        <section className="card chart-card half">
          <div className="card-head">
            <h2>Rows written</h2>
            <span>{total(m?.objects.rowsWrittenBy)}</span>
          </div>
          <BarChart {...chart(m?.objects.rowsWrittenBy)} label={`Rows written, ${rangeName}`} height={180} />
        </section>
        <section className="card chart-card half">
          <div className="card-head">
            <h2>Rows read</h2>
            <span>{total(m?.objects.rowsReadBy)}</span>
          </div>
          <BarChart {...chart(m?.objects.rowsReadBy)} label={`Rows read, ${rangeName}`} height={180} />
        </section>
      </div>

      <SectionHead title="D1" note="dailygoals-accounts" />
      <div className="tiles">
        <Tile
          label="Queries"
          value={m ? grouped(m.d1.readQueries + m.d1.writeQueries) : '—'}
          note={m ? `${grouped(m.d1.readQueries)} read · ${grouped(m.d1.writeQueries)} write` : undefined}
        />
        <Tile label="Rows read" value={m ? grouped(m.d1.rowsRead) : '—'} />
        <Tile label="Rows written" value={m ? grouped(m.d1.rowsWritten) : '—'} />
        <SpreadTile label="Query time" spread={m?.d1.time} />
        <Tile label="Size" value={m ? bytes(m.d1.sizeBytes) : '—'} />
      </div>

      <section className="card accounts">
        <div className="accounts-head">
          <h2>Queries</h2>
          <span className="muted small">by rows read</span>
        </div>
        <div className="table-scroll">
          <table className="list static">
            <thead>
              <tr>
                <th scope="col" style={{ width: '58%' }}>Query</th>
                <th scope="col" className="num" style={{ width: '10%' }}>Calls</th>
                <th scope="col" className="num" style={{ width: '11%' }}>Rows read</th>
                <th scope="col" className="num" style={{ width: '11%' }}>Rows written</th>
                <th scope="col" className="num" style={{ width: '10%' }}>Median</th>
              </tr>
            </thead>
            <tbody>
              {m?.d1.queries.map((q) => (
                <tr key={q.sql}>
                  <td className="sql" title={q.sql}>{q.sql}</td>
                  <td className="num">{grouped(q.calls)}</td>
                  <td className="num">{grouped(q.rowsRead)}</td>
                  <td className="num">{grouped(q.rowsWritten)}</td>
                  <td className="num muted">{ms(q.median)}</td>
                </tr>
              ))}
              {(!m || m.d1.queries.length === 0) && <EmptyRow span={5} text={m ? 'None' : '—'} />}
            </tbody>
          </table>
        </div>
      </section>

      <SectionHead title="Errors" note="7 days, from logs" />
      <section className="card accounts">
        <div className="table-scroll">
          <table className="list static">
            <thead>
              <tr>
                <th scope="col" style={{ width: '16%' }}>Last</th>
                <th scope="col" style={{ width: '16%' }}>Where</th>
                <th scope="col" style={{ width: '58%' }}>Message</th>
                <th scope="col" className="num" style={{ width: '10%' }}>Count</th>
              </tr>
            </thead>
            <tbody>
              {report?.errors?.map((e) => (
                <tr key={`${e.where}\n${e.message}`}>
                  <td className="muted">{`${day(e.last, now)}, ${clock(e.last)}`}</td>
                  <td title={e.where}>{e.where}</td>
                  <td className="strong" title={e.message}>{e.message}</td>
                  <td className="num">{grouped(e.count)}</td>
                </tr>
              ))}
              {!report?.errors?.length && <EmptyRow span={4} text={report?.errors ? 'None' : '—'} />}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

const PLAN = {
  workers: { requests: 10e6, cpuMs: 30e6 },
  durableObjects: { requests: 1e6, gbSeconds: 400e3, rowsRead: 25e9, rowsWritten: 50e6, storedBytes: 5e9 },
  d1: { rowsRead: 25e9, rowsWritten: 50e6, storedBytes: 5e9 },
};

function PlanCard({ plan, now }: { plan: Plan | null; now: number }) {
  const at = (date: string) => day(Date.parse(date), now);
  const used = <T,>(pick: (p: Plan) => T) => (plan ? pick(plan) : null);
  return (
    <section className="card plan" aria-label="Plan">
      <div className="card-head">
        <h2 className="plan-title">{plan ? `Plan · since ${at(plan.since)}` : 'Plan'}</h2>
        {plan && <span>Renews {at(plan.renews)}</span>}
      </div>
      <div className="plan-groups">
        <div className="plan-group">
          <h3>Workers</h3>
          <Meter label="Requests" used={used((p) => p.workers.requests)} included={PLAN.workers.requests} text={short} />
          <Meter label="CPU time" used={used((p) => p.workers.cpuMs)} included={PLAN.workers.cpuMs} text={(n) => `${short(n)} ms`} />
        </div>
        <div className="plan-group">
          <h3>Durable Objects</h3>
          <Meter label="Requests" used={used((p) => p.durableObjects.requests)} included={PLAN.durableObjects.requests} text={short} />
          <Meter label="Duration" used={used((p) => p.durableObjects.gbSeconds)} included={PLAN.durableObjects.gbSeconds} text={gbs} />
          <Meter label="Rows read" used={used((p) => p.durableObjects.rowsRead)} included={PLAN.durableObjects.rowsRead} text={short} />
          <Meter label="Rows written" used={used((p) => p.durableObjects.rowsWritten)} included={PLAN.durableObjects.rowsWritten} text={short} />
          <Meter label="Storage" used={used((p) => p.durableObjects.storedBytes)} included={PLAN.durableObjects.storedBytes} text={bytes} />
        </div>
        <div className="plan-group">
          <h3>D1</h3>
          <Meter label="Rows read" used={used((p) => p.d1.rowsRead)} included={PLAN.d1.rowsRead} text={short} />
          <Meter label="Rows written" used={used((p) => p.d1.rowsWritten)} included={PLAN.d1.rowsWritten} text={short} />
          <Meter label="Storage" used={used((p) => p.d1.storedBytes)} included={PLAN.d1.storedBytes} text={bytes} />
        </div>
      </div>
    </section>
  );
}

function SectionHead({ title, note }: { title: string; note: string }) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      <span>{note}</span>
    </div>
  );
}

function SpreadTile({ label, spread }: { label: string; spread: Spread | undefined }) {
  return <Tile label={label} value={spread ? ms(spread.median) : '—'} note={spread ? `median · p99 ${ms(spread.p99)}` : undefined} />;
}

function EmptyRow({ span, text }: { span: number; text: string }) {
  return (
    <tr>
      <td colSpan={span} className="muted">
        {text}
      </td>
    </tr>
  );
}

function bars(report: CloudflareReport, values: number[]): { bars: Bar[]; ticks: Tick[] } {
  if (report.range === '24h') {
    return {
      bars: report.buckets.map((at, i) => ({ value: values[i] ?? 0, when: `${day(at, report.now)}, ${clock(at)}` })),
      ticks: hourTicks(report.buckets),
    };
  }
  return dailyChart(
    report.buckets.map((at, i) => ({ date: new Date(at).toISOString().slice(0, 10), value: values[i] ?? 0 })),
    report.now,
  );
}

const gbs = (n: number) => `${n < 10 ? Number(n.toFixed(1)) : short(n)} GB-s`;
