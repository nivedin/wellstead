import { router } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import type { TrainingGoal } from '../db/enums';
import { getAccount } from '../db/sync';
import { accountTables, useQuery } from '../db/use-query';
import { ApiError, callAsAccount, getAsAccount, onNewSession } from './account';
import {
  isPlusProduct,
  nextMonth,
  PLUS_MONTHLY,
  REVIEWS_MONTHLY,
  type AppleClaim,
  type GoogleClaim,
  type PlusProduct,
  type PlusStatus,
} from './plus-protocol';
import {
  canBuy,
  entitlements,
  finish,
  onStoreTransaction,
  purchase,
  storeName,
  syncStore,
  type StoreTransaction,
} from './store';

/**
 * Wellstead Plus on the phone. The server decides who has it, from what the store tells it; the phone only hands over
 * purchases and shows what the server says.
 */

/** What the server last said, shared by the screens that show it: undefined until asked, null signed out. */
let known: PlusStatus | null | undefined;
const listeners = new Set<() => void>();

function setKnown(next: PlusStatus | null) {
  known = next;
  listeners.forEach((listener) => listener());
}

let asking: Promise<PlusStatus | null> | null = null;
/** Which session is being asked about: an answer about the one before isn't this one's. */
let session = 0;

/** How long after a plan's paid time ends the server is asked again: time for a renewal to have reached it. */
const AFTER_END = 5_000;
/** The longest a timer can wait. */
const LONGEST_WAIT = 2 ** 31 - 1;

/** Asks the server again, once for screens asking together. Keeps what was known when it can't be reached. */
export function refreshPlus(): Promise<PlusStatus | null> {
  const of = session;
  asking ??= (async () => {
    try {
      const status = await getAsAccount<PlusStatus>('/plus');
      if (of === session) setKnown(status);
    } catch (error) {
      if (of === session && ((error instanceof ApiError && error.status === 401) || known === undefined)) setKnown(null);
    } finally {
      if (of === session) asking = null;
    }
    return known ?? null;
  })();
  return asking;
}

// One account's Plus is never taken for the next one's: it's let go with the session, and a screen showing it asks again.
onNewSession(() => {
  session++;
  asking = null;
  known = undefined;
  listeners.forEach((listener) => listener());
  if (listeners.size > 0) refreshPlus();
});

/**
 * The signed-in account's Plus, asked for again each time a screen showing it opens, each time the app comes back to
 * the front, as from the phone's Settings or Google Play, where a plan can be cancelled too, and as the plan's paid
 * time ends while a screen shows it; null signed out.
 */
export function usePlus(): PlusStatus | null | undefined {
  const signedIn = useQuery(async (db) => (await getAccount(db)) !== null, [], { tables: accountTables });
  useEffect(() => {
    if (signedIn) refreshPlus();
    // Forgotten on signing out, so an account signing in next never sees this one's.
    else if (signedIn === false) setKnown(null);
  }, [signedIn]);
  useEffect(() => {
    if (!signedIn) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshPlus();
    });
    return () => subscription.remove();
  }, [signedIn]);
  const status = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => known,
  );
  useEffect(() => {
    const until = status?.plus?.until;
    if (until === undefined) return;
    // Renewed by then, or gone. Never sooner than AFTER_END, in case this phone's clock runs ahead of the server's.
    const wait = Math.max(until - Date.now() + AFTER_END, AFTER_END);
    if (wait > LONGEST_WAIT) return;
    const timer = setTimeout(refreshPlus, wait);
    return () => clearTimeout(timer);
  }, [status]);
  return signedIn === false ? null : status;
}

/** Hands a purchase to the server, which asks the store about it, then tells the store it's been delivered. */
async function handOver(transaction: StoreTransaction): Promise<PlusStatus> {
  const status =
    storeName === 'google'
      ? await callAsAccount<PlusStatus>('/plus/google', { purchaseToken: transaction.id } satisfies GoogleClaim)
      : await callAsAccount<PlusStatus>('/plus/apple', { transactionId: transaction.id } satisfies AppleClaim);
  await finish(transaction.id);
  setKnown(status);
  return status;
}

export type Bought = { status: 'bought'; plus: PlusStatus } | { status: 'cancelled' | 'pending' | 'unreachable' };

/** A purchase the App Store made that the server couldn't confirm yet, for `reason`. */
export class NotConfirmed extends Error {
  constructor(readonly reason: unknown) {
    super('Purchase not confirmed');
  }
}

/**
 * Buys `product` for the signed-in account. Unreachable when the server can't say which account that is. Throws when
 * the store fails, and `NotConfirmed` when the server does after it: the purchase then stays unfinished, handed over at
 * the next launch or Restore (on Google Play, within three days, or Google refunds it).
 */
export async function buyPlus(product: PlusProduct): Promise<Bought> {
  // Asked now, never remembered: the purchase names the account signed in at this moment, for good.
  const now = await getAsAccount<PlusStatus>('/plus').catch(() => null);
  if (!now) return { status: 'unreachable' };
  const result = await purchase(product, now.token);
  if (result.status !== 'purchased') return result;
  try {
    return { status: 'bought', plus: await handOver(result.transaction) };
  } catch (error) {
    throw new NotConfirmed(error);
  }
}

/**
 * Gives the signed-in account the Plus this Apple or Google Account pays for. Null when it has none; throws an
 * `ApiError` of `in_use` when another Wellstead account has it.
 */
export async function restorePlus(): Promise<PlusStatus | null> {
  const owned = async () => (await entitlements()).filter((t) => isPlusProduct(t.productId));
  let found = await owned();
  if (found.length === 0) {
    await syncStore();
    found = await owned();
  }
  let status: PlusStatus | null = null;
  let refused: unknown = null;
  for (const transaction of found) {
    try {
      status = await handOver(transaction);
    } catch (error) {
      // One that ran out as it was asked about. Any other waits: Lifetime may be this account's where a plan isn't.
      if (!(error instanceof ApiError && error.code === 'unknown_purchase')) refused = error;
    }
  }
  if (status?.plus) return status;
  if (refused) throw refused;
  return null;
}

/**
 * Has the server ask the store again about the Plus this Apple or Google Account pays for, as after the store's own
 * page: a plan cancelled there makes no purchase to hand over, so nothing else would say so until the next look. Never
 * throws.
 */
export async function recheckPlus(): Promise<void> {
  const owned = (await entitlements().catch(() => [])).filter((t) => isPlusProduct(t.productId));
  let told = false;
  for (const transaction of owned) {
    try {
      await handOver(transaction);
      told = true;
    } catch {
      // Another account's, or Apple couldn't be asked: what the server knows will do.
    }
  }
  if (!told) await refreshPlus();
}

/**
 * Hands over purchases made away from the paywall as they come: renewals, another device's, a parent's approval.
 * Those another of the person's accounts has, or that aren't Plus to the store, are let go; others stay for next time.
 */
export function watchPurchases(): () => void {
  return onStoreTransaction((transaction) => {
    if (!isPlusProduct(transaction.productId)) return;
    handOver(transaction).catch(async (error) => {
      if (error instanceof ApiError && (error.code === 'in_use' || error.code === 'unknown_purchase')) {
        await finish(transaction.id).catch(() => {});
      }
    });
  });
}

/**
 * What the paywall was opened for: a feature whose free try is used, or Plus as a whole, from Settings.
 */
export type PlusContext =
  | { from: 'settings' }
  | { from: 'program'; days: number; goal: TrainingGoal }
  | { from: 'review' }
  | { from: 'paste' }
  | { from: 'photo' }
  | { from: 'workout'; name: string };

let opening: PlusContext = { from: 'settings' };
let closing: ((carryOn: boolean) => void) | null = null;

/** Opens the paywall. True once the person has Plus and wants to carry on with what they were doing. */
export function openPlus(context: PlusContext): Promise<boolean> {
  closing?.(false);
  opening = context;
  router.push('/plus');
  return new Promise((resolve) => {
    closing = resolve;
  });
}

/** What the paywall opening now is for; Plus as a whole when it's opened some other way, such as by a link. */
export function takePlusContext(): PlusContext {
  const context = opening;
  opening = { from: 'settings' };
  return context;
}

/** Closes the paywall, carrying on with what opened it or not. */
export function closePlus(carryOn: boolean) {
  const done = closing;
  closing = null;
  router.back();
  done?.(carryOn);
}

/** For the paywall going some other way: nothing carries on. */
export function forgetPlusCaller() {
  closing?.(false);
  closing = null;
}

/** Whether a request was refused for want of requests: a free try used, or a month of Plus's. */
export function noneLeft(error: unknown): error is ApiError {
  return error instanceof ApiError && (error.code === 'no_allowance' || error.code === 'month_limit');
}

/**
 * Offers more requests after `noneLeft`: the paywall for a free try used, or when a month of Plus's come back. True once
 * the person has Plus and wants to carry on. Where Plus can't be bought yet, says the free try is used: `free`.
 */
export async function offerPlus(
  error: ApiError,
  context: PlusContext,
  say: (title: string, message?: string) => Promise<unknown>,
  free: string,
): Promise<boolean> {
  if (error.code === 'month_limit') {
    await say('No more this month', monthUsed(context.from === 'workout'));
    return false;
  }
  if (!canBuy) {
    await say(free);
    return false;
  }
  return openPlus(context);
}

/** What a month of Plus used up says under its title: what Plus includes, and when more come. AI Reviews have their own. */
function monthUsed(workout: boolean, now = Date.now()): string {
  const day = new Date(nextMonth(now)).toLocaleDateString(undefined, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const included = workout ? `${REVIEWS_MONTHLY} AI Reviews` : `${PLUS_MONTHLY} programs, photos or weekly reviews`;
  return `Plus includes ${included} a month. More on ${day}.`;
}
