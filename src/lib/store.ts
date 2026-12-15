import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

import type { StoreName } from './plus-protocol';

/**
 * The store Plus is bought in (`modules/store`): the App Store through StoreKit 2 on iPhone, Google Play Billing on
 * Android. Without the module, everything here says so by `canBuy`.
 */

/** This phone's store. */
export const storeName: StoreName = process.env.EXPO_OS === 'android' ? 'google' : 'apple';

/** The store and the account its purchases belong to, as people call them. */
export const storeWords =
  storeName === 'google'
    ? { store: 'Google Play', account: 'Google Account' }
    : { store: 'the App Store', account: 'Apple Account' };

/** A product as the store sells it to this person: the price in their currency, written as their store writes it. */
export type StoreProduct = {
  id: string;
  /** "$39.99", "39,99 €". */
  displayPrice: string;
  /** A year's price over twelve, written the same way; null for a month's plan. */
  monthlyPrice: string | null;
  price: number;
};

/** A purchase the store made, by Apple's transaction id or Google Play's purchase token, which the server looks up. */
export type StoreTransaction = { id: string; productId: string };

export type Purchase = { status: 'purchased'; transaction: StoreTransaction } | { status: 'cancelled' | 'pending' };

const Store = requireOptionalNativeModule<{
  products(ids: string[]): Promise<StoreProduct[]>;
  purchase(id: string, token: string): Promise<{ status: 'purchased' | 'cancelled' | 'pending'; id?: string; productId?: string }>;
  finish(id: string): Promise<void>;
  entitlements(): Promise<StoreTransaction[]>;
  sync(): Promise<void>;
  manage(product?: string): Promise<void>;
  addListener(event: 'onTransaction', listener: (transaction: StoreTransaction) => void): EventSubscription;
}>('Store');

export const canBuy = Store !== null;

/** The products, those the store sells here; none without a store. */
export async function storeProducts(ids: readonly string[]): Promise<StoreProduct[]> {
  return (await Store?.products([...ids])) ?? [];
}

/**
 * Shows the store's sheet for `id`, naming the account it's bought for by `token`. Pending while someone has to
 * approve or pay for it, such as a parent: it comes through `onStoreTransaction` once they do.
 */
export async function purchase(id: string, token: string): Promise<Purchase> {
  if (!Store) return { status: 'cancelled' };
  const result = await Store.purchase(id, token);
  if (result.status === 'purchased' && result.id && result.productId) {
    return { status: 'purchased', transaction: { id: result.id, productId: result.productId } };
  }
  return { status: result.status === 'pending' ? 'pending' : 'cancelled' };
}

/** Tells the store the purchase has been delivered: StoreKit stops offering it again, and Google Play keeps it. */
export async function finish(id: string): Promise<void> {
  await Store?.finish(id);
}

/** The subscriptions the Apple or Google Account has now. */
export async function entitlements(): Promise<StoreTransaction[]> {
  return (await Store?.entitlements()) ?? [];
}

/**
 * Brings the Apple Account's purchases up to date, asking it to sign in if it has to: only when someone taps Restore.
 * Google Play's are always current.
 */
export async function syncStore(): Promise<void> {
  await Store?.sync();
}

/**
 * The store's own place for changing or cancelling a subscription: Apple's sheet, or Google Play's page for `product`.
 * Done once the person is back.
 */
export async function manageSubscriptions(product: string): Promise<void> {
  await (storeName === 'google' ? Store?.manage(product) : Store?.manage());
}

/** Purchases made away from this screen: renewals, another device's, those a parent approved. */
export function onStoreTransaction(listener: (transaction: StoreTransaction) => void): () => void {
  const subscription = Store?.addListener('onTransaction', listener);
  return () => subscription?.remove();
}
