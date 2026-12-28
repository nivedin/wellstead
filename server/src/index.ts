import { createRemoteJWKSet } from 'jose';

import {
  AI_BYTES,
  isPasteRequest,
  isProgramRequest,
  isReportRequest,
  isReviewRequest,
} from '../../src/lib/ai-protocol';
import { isPhotoRequest, PHOTO_BYTES, type PhotoProblem } from '../../src/lib/photo-protocol';
import { isAppleClaim, isGoogleClaim, type StoreName } from '../../src/lib/plus-protocol';
import {
  isAppleProof,
  SIGN_IN_BYTES,
  SYNC_BYTES,
  type AppleProof,
  type ErrorBody,
  type ErrorCode,
  type Provider,
  type SignInResponse,
} from '../../src/lib/sync-protocol';
import { isWorkoutReviewRequest } from '../../src/lib/workout-review-protocol';
import {
  buildProgram,
  claude,
  forgetMarks,
  readPasted,
  readPhoto,
  reviewTraining,
  reviewWorkout,
  type Refusal,
} from './ai';
import { accountView, appleIdentity, deleteAccount, link, signInWith, unlink, useNonce, type Store } from './accounts';
import { appleConfig, codeForDeletion, revokeAtDeletion, storeAppleToken, type AppleSecrets } from './apple';
import { appleBilling, appStoreConfig, fromApple, notifiedTransaction, type AppStoreSecrets } from './app-store';
import { fromPlay, notifiedToken, playBilling, playConfig, type PlaySecrets } from './play';
import { bringUpToDate, claim, plusStatus, refresh, type Billing, type Stores } from './plus';
import {
  forgetDeleted,
  passOn,
  report as reportPurchase,
  reportWaiting,
  revenueCatConfig,
  type RevenueCatEnv,
} from './revenuecat';
import { sha256Hex, verifyApple, verifyGoogle, type Proven } from './proof';
import { keepReport } from './report';
import { parseSync } from './store';

export { AdminApi } from './admin-api';
export { UserData } from './user-data';

type Account = { id: string; email: string; name: string; given_name: string; photo: string | null };

/**
 * The app's API:
 * - POST /auth/google with Google's ID token, or POST /auth/apple with Apple's proof: signs in, making
 *   the account the first time.
 * - POST /sync: swaps changes with the phone (see `sync` in store.ts).
 * - DELETE /data: empties the account, for a phone whose data replaces it, and answers with the new epoch.
 * - POST /auth/sign-out: ends this phone's session.
 * - POST /auth/sign-out/all: ends the account's session on every phone.
 * - GET /account: the profile and the ways to sign in to it.
 * - POST /account/identities/google | apple, with that provider's proof: adds it as a way in (see `link`).
 * - DELETE /account/identities/google | apple, with a fresh proof (`UnlinkRequest`): removes it, while
 *   another way in remains (see `unlink`).
 * - DELETE /account, optionally with a fresh Apple proof: removes the account and everything in it, and
 *   withdraws the app's access to the person's Apple Account.
 * - POST /ai/program with a `ProgramRequest`: a program from Claude, counted against the account's allowance, once
 *   however often the same one is asked for within a day (see `reserve`).
 * - POST /ai/review with a `ReviewRequest`: changes for the week from Claude, counted the same way.
 * - POST /ai/paste with a `PasteRequest`: a pasted program in the app's form, counted the same way unless the
 *   text wasn't a program.
 * - POST /ai/photo with a `PhotoRequest`: the workouts in a photo, counted the same way unless there are none or it
 *   can't be read. The photo goes to Claude and is kept nowhere.
 * - POST /ai/workout with a `WorkoutReviewRequest`: a review of one workout, counted on its own.
 * - POST /ai/report with a `ReportRequest`: keeps an answer someone reported, for a person to read.
 * - GET /plus: the account's Wellstead Plus (`PlusStatus`).
 * - POST /plus/apple with an `AppleClaim`, or POST /plus/google with a `GoogleClaim`: gives the account the
 *   purchase, once its store confirms it, and answers with the account's Plus.
 * - POST /app-store/notifications: Apple's App Store Server Notifications, each a cue to ask Apple about the
 *   purchase it names. Only from Apple's network, 17.0.0.0/8.
 * - POST /play/notifications: Google Play's real-time developer notifications, pushed by Pub/Sub, each a cue to ask
 *   Google about the purchase it names. Only with Google's token for the push subscription's service account.
 * Everything but signing in and the stores' notifications needs `Authorization: Bearer <token>`.
 * Once a day it also sends RevenueCat what it hasn't taken yet, and has it delete accounts that are gone.
 */
const DAY = 24 * 60 * 60 * 1000;
/** A phone unopened this long signs in again. */
const SESSION_IDLE = 90 * DAY;
/** Phones signed in to one account at a time; the longest unused go first. */
const SESSION_LIMIT = 20;
/** The most the server reads of a purchase handed over, and of a notification from Apple. */
const CLAIM_BYTES = 1024;
const NOTIFICATION_BYTES = 64 * 1024;

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const route = `${request.method} ${new URL(request.url).pathname}`;
    try {
      if (route === 'POST /auth/google' || route === 'POST /auth/apple') {
        // Nothing but the address says who this is yet.
        const from = request.headers.get('CF-Connecting-IP') ?? 'unknown';
        if (!(await env.SIGN_IN_LIMIT.limit({ key: from })).success) return error(429, 'Too many requests');
        return await signIn(request, env, ctx, route === 'POST /auth/apple' ? 'apple' : 'google');
      }
      if (route === 'POST /app-store/notifications') {
        const from = request.headers.get('CF-Connecting-IP');
        if (!fromApple(from)) {
          console.error('App Store notification refused: not from Apple');
          return error(403, 'Not allowed');
        }
        if (!(await env.SIGN_IN_LIMIT.limit({ key: `notify:${from}` })).success) return error(429, 'Too many requests');
        return await notified(request, env, ctx);
      }
      if (route === 'POST /play/notifications') {
        const from = request.headers.get('CF-Connecting-IP') ?? 'unknown';
        if (!(await env.SIGN_IN_LIMIT.limit({ key: `notify:${from}` })).success) return error(429, 'Too many requests');
        return await playNotified(request, env, ctx);
      }

      const session = await authenticate(request, env, ctx);
      if (!session) return error(401, 'Not signed in');
      const accountId = session.account.id;
      if (!(await env.ACCOUNT_LIMIT.limit({ key: accountId })).success) return error(429, 'Too many requests');
      const data = env.USER_DATA.getByName(accountId);

      switch (route) {
        case 'POST /sync': {
          const body = parseSync(await readJson(request, SYNC_BYTES));
          if (!body) return error(400, 'Malformed sync');
          const answer = await data.sync(body);
          if (answer === 'full') return error(507, 'Account is full');
          // The account is going, or was about to: the phone tries again, and then hears which.
          if (answer === 'closed') return error(503, 'Try again');
          return Response.json(answer);
        }
        case 'DELETE /data': {
          const epoch = await data.clear();
          return epoch === null ? error(503, 'Try again') : Response.json({ epoch });
        }
        case 'POST /auth/sign-out':
          await env.DB.prepare('DELETE FROM session WHERE token_hash = ?').bind(session.tokenHash).run();
          return new Response(null, { status: 204 });
        case 'POST /auth/sign-out/all':
          await env.DB.prepare('DELETE FROM session WHERE account_id = ?').bind(accountId).run();
          return new Response(null, { status: 204 });
        case 'GET /account':
          return await view(env, accountId);
        case 'POST /account/identities/google':
        case 'POST /account/identities/apple':
          return await addIdentity(request, env, ctx, accountId, route.endsWith('apple') ? 'apple' : 'google');
        case 'DELETE /account/identities/google':
        case 'DELETE /account/identities/apple':
          return await removeIdentity(request, env, ctx, accountId, route.endsWith('apple') ? 'apple' : 'google');
        case 'DELETE /account':
          return await closeAccount(request, env, ctx, accountId);
        case 'POST /ai/program':
          return await program(request, env, ctx, accountId);
        case 'POST /ai/review':
          return await review(request, env, ctx, accountId);
        case 'POST /ai/paste':
          return await paste(request, env, ctx, accountId);
        case 'POST /ai/photo':
          return await photo(request, env, ctx, accountId);
        case 'POST /ai/workout':
          return await workoutReview(request, env, ctx, accountId);
        case 'POST /ai/report':
          return await report(request, env, accountId);
        case 'GET /plus': {
          const now = Date.now();
          await bringUpToDate(env.DB, stores(env, ctx), accountId, now);
          return Response.json(await plusStatus(env.DB, accountId, now));
        }
        case 'POST /plus/apple':
        case 'POST /plus/google':
          return await claimPurchase(request, env, ctx, accountId, route.endsWith('google') ? 'google' : 'apple');
        default:
          return error(404, 'Not found');
      }
    } catch (e) {
      if (e instanceof TooLarge) return error(413, 'Too large');
      console.error(route, e);
      return error(500, 'Something went wrong');
    }
  },
  /** Daily (`triggers` in wrangler.jsonc). */
  async scheduled(_controller, env, ctx): Promise<void> {
    await forgetMarks(env.DB, Date.now());
    const config = revenueCat(env);
    if (!config) return;
    await forgetDeleted(env.DB, config);
    await reportWaiting(env.DB, config, stores(env, ctx), Date.now());
  },
} satisfies ExportedHandler<Env>;

class TooLarge extends Error {}

/** The body as text. Stops reading at `limit` bytes, whatever the header says. */
async function readText(request: Request, limit: number): Promise<string> {
  if (Number(request.headers.get('Content-Length') ?? 0) > limit) throw new TooLarge();
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new TooLarge();
    }
    chunks.push(value);
  }
  return await new Blob(chunks).text();
}

/** The body as JSON, or null when it isn't. */
async function readJson(request: Request, limit: number): Promise<unknown> {
  return parsed(await readText(request, limit));
}

/** Text as JSON, or null when it isn't. */
function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const error = (status: number, message: string, code?: ErrorCode) =>
  Response.json((code ? { error: message, code } : { error: message }) satisfies ErrorBody, { status });

// Kept between requests, so each provider's keys are fetched once per isolate, not per sign-in.
let googleJwks: ReturnType<typeof createRemoteJWKSet> | undefined;
let appleJwks: ReturnType<typeof createRemoteJWKSet> | undefined;

/** Account ids' synced rows, in their Durable Objects. */
const store = (env: Env): Store => ({
  closeIfEmpty: (id) => env.USER_DATA.getByName(id).closeIfEmpty(),
  reopen: (id) => env.USER_DATA.getByName(id).reopen(),
  destroy: (id) => env.USER_DATA.getByName(id).destroy(),
});

const apple = (env: Env) => appleConfig(env as Env & AppleSecrets);
const appStore = (env: Env) => appStoreConfig(env as Env & AppStoreSecrets);

// Kept between requests, so Google's access token is traded once an hour per isolate, not per request.
let play: Billing | undefined;

/** Google Play, once its key is set. */
function googlePlay(env: Env): Billing | undefined {
  const config = playConfig(env as Env & PlaySecrets);
  if (!config) return undefined;
  play ??= playBilling(config);
  return play;
}

const revenueCat = (env: Env) => revenueCatConfig(env as RevenueCatEnv);

/** The stores Plus is sold in whose secrets are set, each passing what it keeps on to RevenueCat once that's set up. */
function stores(env: Env, ctx: ExecutionContext): Stores {
  const config = revenueCat(env);
  const kept: Billing['kept'] = config
    ? (accountId, subscription, now) => ctx.waitUntil(reportPurchase(env.DB, config, accountId, subscription, now))
    : undefined;
  const apple = appStore(env);
  const google = googlePlay(env);
  return { apple: apple ? { ...appleBilling(apple), kept } : undefined, google: google ? { ...google, kept } : undefined };
}

/**
 * Who the provider's proof in `body` says this is, or the answer refusing it. An Apple proof's nonce is
 * used up here, whatever happens next.
 */
async function prove(body: unknown, provider: Provider, env: Env, now: number): Promise<Proven | Response> {
  if (provider === 'google') {
    const idToken = (body as { idToken?: unknown } | null)?.idToken;
    if (typeof idToken !== 'string') return error(400, 'Missing idToken');
    googleJwks ??= createRemoteJWKSet(new URL(env.GOOGLE_JWKS_URL));
    return (await verifyGoogle(idToken, googleJwks, env.GOOGLE_CLIENT_ID, now)) ?? error(401, 'Invalid Google sign-in');
  }
  if (!isAppleProof(body)) return error(400, 'Malformed sign-in');
  appleJwks ??= createRemoteJWKSet(new URL(env.APPLE_JWKS_URL));
  const proven = await verifyApple(body, appleJwks, env.APPLE_CLIENT_ID, now);
  if (!proven || !(await useNonce(env.DB, proven.nonceHash, proven.usableUntil, now))) {
    return error(401, 'Invalid Apple sign-in');
  }
  return proven;
}

/** Keeps Apple's refresh token for later withdrawal, after answering. */
function keepAppleToken(env: Env, ctx: ExecutionContext, proven: Proven) {
  if (proven.provider === 'apple' && proven.authorizationCode) {
    ctx.waitUntil(storeAppleToken(env.DB, apple(env), proven.subject, proven.authorizationCode));
  }
}

async function signIn(request: Request, env: Env, ctx: ExecutionContext, provider: Provider): Promise<Response> {
  const now = Date.now();
  const proven = await prove(await readJson(request, SIGN_IN_BYTES), provider, env, now);
  if (proven instanceof Response) return proven;

  const accountId = await signInWith(env.DB, proven, now);
  keepAppleToken(env, ctx, proven);
  const token = await createSession(env, accountId, now);
  const [account, data] = await Promise.all([
    accountView(env.DB, accountId),
    env.USER_DATA.getByName(accountId).summary(),
  ]);
  if (!account) throw new Error('Account gone after signing in');
  const response: SignInResponse = { token, profile: account.profile, data, identities: account.identities };
  return Response.json(response);
}

async function view(env: Env, accountId: string): Promise<Response> {
  const account = await accountView(env.DB, accountId);
  return account ? Response.json(account) : error(401, 'Not signed in');
}

async function addIdentity(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  accountId: string,
  provider: Provider,
): Promise<Response> {
  const now = Date.now();
  const proven = await prove(await readJson(request, SIGN_IN_BYTES), provider, env, now);
  if (proven instanceof Response) return proven;
  const result = await link(env.DB, store(env), accountId, proven, now);
  if (!result.ok) {
    return result.code === 'in_use'
      ? error(409, 'In use by another account', 'in_use')
      : error(409, 'Account already has this provider', 'has_provider');
  }
  keepAppleToken(env, ctx, proven);
  return await view(env, accountId);
}

/** Which provider an `UnlinkRequest` proves with, and its proof, unchecked; null when it's neither. */
function unlinkProof(body: unknown): { provider: Provider; proof: unknown } | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const { google, apple } = body as Record<string, unknown>;
  if ((google == null) === (apple == null)) return null;
  return google != null ? { provider: 'google', proof: google } : { provider: 'apple', proof: apple };
}

async function removeIdentity(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  accountId: string,
  provider: Provider,
): Promise<Response> {
  const sent = unlinkProof(await readJson(request, SIGN_IN_BYTES));
  if (!sent) return error(400, 'Missing proof');
  const now = Date.now();
  const proven = await prove(sent.proof, sent.provider, env, now);
  if (proven instanceof Response) return proven;

  const result = await unlink(env.DB, accountId, provider, proven, now);
  if (!result.ok) {
    if (result.code === 'last') return error(409, 'Last sign-in method', 'last');
    if (result.code === 'not_allowed') return error(403, 'Prove this one or one added before it', 'not_allowed');
    return error(404, 'Not linked');
  }
  if (provider === 'apple') {
    // The code Apple's sheet gave just now, too: the stored token may be missing or Apple's grant renewed.
    const code = proven.provider === 'apple' ? (proven.authorizationCode ?? null) : null;
    if (result.refreshToken || code) ctx.waitUntil(revokeAtDeletion(apple(env), accountId, result.refreshToken, code));
  } else {
    keepAppleToken(env, ctx, proven);
  }
  return await view(env, accountId);
}

/** Deletes the account. Old apps send no body; an iPhone may send a fresh Apple proof (`DeleteAccountRequest`). */
async function closeAccount(request: Request, env: Env, ctx: ExecutionContext, accountId: string): Promise<Response> {
  const text = await readText(request, SIGN_IN_BYTES);
  let proof: AppleProof | undefined;
  if (text.trim()) {
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return error(400, 'Malformed sign-in');
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return error(400, 'Malformed sign-in');
    const sent = (body as { apple?: unknown }).apple;
    if (sent != null && !isAppleProof(sent)) return error(400, 'Malformed sign-in');
    proof = sent ?? undefined;
  }

  const now = Date.now();
  const identity = await appleIdentity(env.DB, accountId);
  let code: string | null = null;
  if (proof) {
    appleJwks ??= createRemoteJWKSet(new URL(env.APPLE_JWKS_URL));
    code = await codeForDeletion(env.DB, accountId, proof, appleJwks, env.APPLE_CLIENT_ID, now);
  }
  await deleteAccount(env.DB, store(env), accountId);
  if (identity || code) ctx.waitUntil(revokeAtDeletion(apple(env), accountId, identity?.refreshToken ?? null, code));
  const watching = revenueCat(env);
  if (watching) ctx.waitUntil(forgetDeleted(env.DB, watching));
  return new Response(null, { status: 204 });
}

type AiSecrets = { ANTHROPIC_API_KEY?: string };

/** Whether Claude was asked and gave nothing to use, as against the account having no request to make. */
const noAnswer = (reason: Refusal | 'no_answer' | PhotoProblem): reason is 'no_answer' | PhotoProblem =>
  reason === 'no_answer' || reason === 'not_program' || reason === 'unreadable';

async function program(request: Request, env: Env, ctx: ExecutionContext, accountId: string): Promise<Response> {
  const body = await readJson(request, AI_BYTES);
  if (!isProgramRequest(body)) return error(400, 'Malformed request');
  const key = (env as Env & AiSecrets).ANTHROPIC_API_KEY;
  if (!key) return error(503, 'Not available');
  const now = Date.now();
  await bringUpToDate(env.DB, stores(env, ctx), accountId, now);
  const result = await buildProgram(env.DB, claude(key, 'program'), accountId, body, now);
  if (result.ok) return Response.json(result.value);
  return noAnswer(result.reason) ? error(502, 'No program came back') : refused(result.reason);
}

async function review(request: Request, env: Env, ctx: ExecutionContext, accountId: string): Promise<Response> {
  const body = await readJson(request, AI_BYTES);
  if (!isReviewRequest(body)) return error(400, 'Malformed request');
  const key = (env as Env & AiSecrets).ANTHROPIC_API_KEY;
  if (!key) return error(503, 'Not available');
  const now = Date.now();
  await bringUpToDate(env.DB, stores(env, ctx), accountId, now);
  const result = await reviewTraining(env.DB, claude(key, 'review'), accountId, body, now);
  if (result.ok) return Response.json(result.value);
  return noAnswer(result.reason) ? error(502, 'No review came back') : refused(result.reason);
}

async function paste(request: Request, env: Env, ctx: ExecutionContext, accountId: string): Promise<Response> {
  const body = await readJson(request, AI_BYTES);
  if (!isPasteRequest(body)) return error(400, 'Malformed request');
  const key = (env as Env & AiSecrets).ANTHROPIC_API_KEY;
  if (!key) return error(503, 'Not available');
  const now = Date.now();
  await bringUpToDate(env.DB, stores(env, ctx), accountId, now);
  const result = await readPasted(env.DB, claude(key, 'paste'), accountId, body, now);
  if (result.ok) return Response.json(result.value);
  if (result.reason === 'not_program') return error(422, 'Not a program', 'not_program');
  return noAnswer(result.reason) ? error(502, 'No program came back') : refused(result.reason);
}

async function photo(request: Request, env: Env, ctx: ExecutionContext, accountId: string): Promise<Response> {
  const body = await readJson(request, PHOTO_BYTES);
  if (!isPhotoRequest(body)) return error(400, 'Malformed request');
  const key = (env as Env & AiSecrets).ANTHROPIC_API_KEY;
  if (!key) return error(503, 'Not available');
  const now = Date.now();
  await bringUpToDate(env.DB, stores(env, ctx), accountId, now);
  const result = await readPhoto(env.DB, claude(key, 'photo'), accountId, body, now);
  if (result.ok) return Response.json(result.value);
  if (result.reason === 'not_program') return error(422, 'No workout in the photo', result.reason);
  if (result.reason === 'unreadable') return error(422, 'Can’t be read', result.reason);
  return noAnswer(result.reason) ? error(502, 'No workout came back') : refused(result.reason);
}

async function workoutReview(request: Request, env: Env, ctx: ExecutionContext, accountId: string): Promise<Response> {
  const body = await readJson(request, AI_BYTES);
  if (!isWorkoutReviewRequest(body)) return error(400, 'Malformed request');
  const key = (env as Env & AiSecrets).ANTHROPIC_API_KEY;
  if (!key) return error(503, 'Not available');
  const now = Date.now();
  await bringUpToDate(env.DB, stores(env, ctx), accountId, now);
  const result = await reviewWorkout(env.DB, claude(key, 'workout'), accountId, body, now);
  if (result.ok) return Response.json(result.value);
  return noAnswer(result.reason) ? error(502, 'No review came back') : refused(result.reason);
}

/**
 * The answer when no request was made: Claude is turned off for the account, or it has none left, the free try of
 * the kind being used, or Plus's month.
 */
const refused = (reason: Refusal) =>
  reason === 'blocked' ? error(403, 'Turned off for this account', reason) : error(402, 'No requests left', reason);

async function report(request: Request, env: Env, accountId: string): Promise<Response> {
  const body = await readJson(request, AI_BYTES);
  if (!isReportRequest(body)) return error(400, 'Malformed request');
  if (!(await keepReport(env.DB, accountId, body, Date.now()))) return error(429, 'Too many reports');
  // For whoever reads the reports: that one came, never what it says or whose it is.
  console.log(`AI answer reported: ${body.kind}, ${body.reason}`);
  return new Response(null, { status: 204 });
}

async function claimPurchase(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  accountId: string,
  store: StoreName,
): Promise<Response> {
  const body = await readJson(request, CLAIM_BYTES);
  const id =
    store === 'google'
      ? isGoogleClaim(body)
        ? body.purchaseToken
        : null
      : isAppleClaim(body)
        ? body.transactionId
        : null;
  if (id === null) return error(400, 'Malformed request');
  const billing = stores(env, ctx)[store];
  if (!billing) return error(503, 'Not available');
  const now = Date.now();
  switch (await claim(env.DB, billing, accountId, id, now)) {
    case 'unavailable':
      return error(503, 'Try again');
    case 'unknown':
      return error(422, 'Not a purchase of Plus', 'unknown_purchase');
    case 'in_use':
      return error(409, 'Another account has this purchase', 'in_use');
    case 'ok':
      return Response.json(await plusStatus(env.DB, accountId, now));
  }
}

/** Apple's answer is always the purchase as Apple now has it, so a notification is only read for which one. */
async function notified(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const config = appStore(env);
  const billing = stores(env, ctx).apple;
  // Apple tries again later.
  if (!config || !billing) return error(503, 'Not available');
  const text = await readText(request, NOTIFICATION_BYTES);
  const transaction = notifiedTransaction(parsed(text), config.bundleId);
  if (transaction && !(await refresh(env.DB, billing, transaction, Date.now()))) return error(503, 'Try again');
  const watching = revenueCat(env);
  if (transaction && watching) ctx.waitUntil(passOn(env.DB, watching, transaction, text));
  return new Response(null, { status: 200 });
}

/**
 * Google's answer is always the purchase as Google now has it, so a notification is only read for which one. Any
 * answer but 503 tells Pub/Sub it arrived.
 */
async function playNotified(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const config = playConfig(env as Env & PlaySecrets);
  const billing = stores(env, ctx).google;
  // Pub/Sub tries again later.
  if (!config || !billing) return error(503, 'Not available');
  const endpoint = new URL(request.url);
  endpoint.search = '';
  googleJwks ??= createRemoteJWKSet(new URL(env.GOOGLE_JWKS_URL));
  const now = Date.now();
  if (!(await fromPlay(request.headers.get('Authorization'), endpoint.href, config, googleJwks, now))) {
    console.error('Google Play notification refused: not from Google');
    return error(403, 'Not allowed');
  }
  const token = notifiedToken(await readJson(request, NOTIFICATION_BYTES));
  if (token && !(await refresh(env.DB, billing, token, now))) return error(503, 'Try again');
  return new Response(null, { status: 204 });
}

async function createSession(env: Env, accountId: string, now: number): Promise<string> {
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO session (token_hash, account_id, created_at, used_at) VALUES (?, ?, ?, ?)').bind(
      await sha256Hex(token),
      accountId,
      now,
      now,
    ),
    // Sign-ins left unfinished and phones long gone would otherwise stay for good.
    env.DB.prepare(
      `DELETE FROM session WHERE account_id = ?1 AND (used_at < ?2 OR token_hash NOT IN (
         SELECT token_hash FROM session WHERE account_id = ?1 ORDER BY used_at DESC LIMIT ?3))`,
    ).bind(accountId, now - SESSION_IDLE, SESSION_LIMIT),
  ]);
  return token;
}

async function authenticate(request: Request, env: Env, ctx: ExecutionContext) {
  const token = request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const found = await env.DB.prepare(
    `SELECT account.id, account.email, account.name, account.given_name, account.photo, session.used_at
     FROM session JOIN account ON account.id = session.account_id WHERE session.token_hash = ?`,
  )
    .bind(tokenHash)
    .first<Account & { used_at: number }>();
  if (!found) return null;

  const { used_at, ...account } = found;
  const now = Date.now();
  if (now - used_at > SESSION_IDLE) {
    await env.DB.prepare('DELETE FROM session WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }
  // Once a day is enough to know a phone is still in use.
  if (now - used_at > DAY) {
    ctx.waitUntil(env.DB.prepare('UPDATE session SET used_at = ? WHERE token_hash = ?').bind(now, tokenHash).run());
  }
  return { account, tokenHash };
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}
