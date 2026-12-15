import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

/**
 * The App Store, through StoreKit 2 (`modules/store`). There's no store module on Android: Plus is bought on iPhone for
 * now, and everything here says so by `canBuy`.
 */

/** A product as the App Store sells it to this person: the price in their currency, written as their store writes it. */
export type StoreProduct = {
  id: string;
  /** "$39.99", "39,99 €". */
  displayPrice: string;
  /** A year's price over twelve, written the same way; null for a month's plan. */
  monthlyPrice: string | null;
  price: number;
};

/** A purchase the App Store made, by its id, which the server looks up with Apple. */
export type StoreTransaction = { id: string; productId: string };

export type Purchase = { status: 'purchased'; transaction: StoreTransaction } | { status: 'cancelled' | 'pending' };

const Store = requireOptionalNativeModule<{
  products(ids: string[]): Promise<StoreProduct[]>;
  purchase(id: string, token: string): Promise<{ status: 'purchased' | 'cancelled' | 'pending'; id?: string; productId?: string }>;
  finish(id: string): Promise<void>;
  entitlements(): Promise<StoreTransaction[]>;
  sync(): Promise<void>;
  manage(): Promise<void>;
  addListener(event: 'onTransaction', listener: (transaction: StoreTransaction) => void): EventSubscription;
}>('Store');

export const canBuy = Store !== null;

/** The products, those the App Store sells here; none without a store. */
export async function storeProducts(ids: readonly string[]): Promise<StoreProduct[]> {
  return (await Store?.products([...ids])) ?? [];
}

/**
 * Shows the App Store's sheet for `id`, naming the account it's bought for by `token`. Pending while someone has to
 * approve it, such as a parent: it comes through `onStoreTransaction` once they do.
 */
export async function purchase(id: string, token: string): Promise<Purchase> {
  if (!Store) return { status: 'cancelled' };
  const result = await Store.purchase(id, token);
  if (result.status === 'purchased' && result.id && result.productId) {
    return { status: 'purchased', transaction: { id: result.id, productId: result.productId } };
  }
  return { status: result.status === 'pending' ? 'pending' : 'cancelled' };
}

/** Tells the App Store the purchase has been delivered, so it stops offering it again. */
export async function finish(id: string): Promise<void> {
  await Store?.finish(id);
}

/** The subscriptions the Apple Account has now. */
export async function entitlements(): Promise<StoreTransaction[]> {
  return (await Store?.entitlements()) ?? [];
}

/** Brings the Apple Account's purchases up to date, asking it to sign in if it has to: only when someone taps Restore. */
export async function syncStore(): Promise<void> {
  await Store?.sync();
}

/** The App Store's own sheet for changing or cancelling a subscription. */
export async function manageSubscriptions(): Promise<void> {
  await Store?.manage();
}

/** Purchases made away from this screen: renewals, another device's, those a parent approved. */
export function onStoreTransaction(listener: (transaction: StoreTransaction) => void): () => void {
  const subscription = Store?.addListener('onTransaction', listener);
  return () => subscription?.remove();
}
