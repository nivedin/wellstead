import type { AdminCalls } from '../../src/lib/admin-protocol';

import { passedAccess, type AccessSecrets } from './access';
import { readUsage, type CloudflareSecrets } from './analytics';
import { RANGES, readCloudflare, type Range } from './cloudflare';
import type { Overview } from './report';

type Secrets = AccessSecrets & CloudflareSecrets & { DEV_LOCAL?: string };

const SECURITY = {
  'content-security-policy':
    "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

/**
 * The owner's admin dashboard. Every request, the page included, must have come through Cloudflare Access;
 * on this machine `DEV_LOCAL=1` in .dev.vars lets localhost in.
 */
export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const secrets = env as Env & Secrets;
    const local = secrets.DEV_LOCAL === '1' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    if (!local && !(await passedAccess(request, secrets))) return secured(new Response('Forbidden', { status: 403 }));
    if (url.pathname.startsWith('/api/')) return secured(await api(request, url, env));
    return secured(await env.ASSETS.fetch(request));
  },
} satisfies ExportedHandler<Env>;

async function api(request: Request, url: URL, env: Env): Promise<Response> {
  const admin = env.API as unknown as AdminCalls;
  if (url.pathname === '/api/overview' && request.method === 'GET') {
    const now = Date.now();
    const [accounts, usage] = await Promise.all([admin.accounts(), usageOrNull(env, now)]);
    return json({ now, accounts, usage } satisfies Overview);
  }
  if (url.pathname === '/api/cloudflare' && request.method === 'GET') {
    const range = url.searchParams.get('range') as Range;
    if (!RANGES.includes(range)) return new Response('Bad request', { status: 400 });
    return json(await readCloudflare(env as Env & CloudflareSecrets, range, Date.now()));
  }
  const opened = /^\/api\/accounts\/([\w-]{1,64})$/.exec(url.pathname);
  if (opened && request.method === 'GET') {
    const detail = await admin.account(opened[1]);
    return detail ? json(detail) : new Response('Not found', { status: 404 });
  }
  const blocking = /^\/api\/accounts\/([\w-]{1,64})\/ai-blocked$/.exec(url.pathname);
  if (blocking && request.method === 'PUT') {
    // A page elsewhere can't make the browser send this with the Access cookie.
    if (request.headers.get('origin') !== url.origin) return new Response('Forbidden', { status: 403 });
    const body = (await request.json().catch(() => null)) as { blocked?: unknown } | null;
    if (typeof body?.blocked !== 'boolean') return new Response('Bad request', { status: 400 });
    const found = await admin.setAiBlocked(blocking[1], body.blocked);
    return found ? json({ blocked: body.blocked }) : new Response('Not found', { status: 404 });
  }
  return new Response('Not found', { status: 404 });
}

async function usageOrNull(env: Env, now: number) {
  try {
    return await readUsage(env as Env & CloudflareSecrets, Number(env.BILLING_DAY) || 1, now);
  } catch (e) {
    console.error('Admin: no usage from Cloudflare', e);
    return null;
  }
}

const json = (body: unknown) => Response.json(body, { headers: { 'cache-control': 'no-store' } });

function secured(response: Response): Response {
  const copy = new Response(response.body, response);
  for (const [name, value] of Object.entries(SECURITY)) copy.headers.set(name, value);
  return copy;
}
