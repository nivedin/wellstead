/// <reference types="node" />
import { exportPKCS8, generateKeyPair } from 'jose';

import type { AppStoreConfig } from './app-store';

/** Stand-ins for the App Store Server API, for tests. */

export const signing = await generateKeyPair('ES256', { extractable: true });

export const appStore: AppStoreConfig = {
  key: await exportPKCS8(signing.privateKey),
  keyId: 'IAPKEY1234',
  issuerId: '57246542-96fe-1a63-e053-0824d011072a',
  bundleId: 'com.nivedin.dailygoals',
};

export const DAY = 24 * 60 * 60 * 1000;

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** A JWS as Apple signs them. Only its payload is read: it came from Apple over HTTPS. */
export const jws = (payload: object) => `${b64({ alg: 'ES256', x5c: ['leaf', 'intermediate', 'root'] })}.${b64(payload)}.c2ln`;

export type Entry = {
  /** 1 active, 2 expired, 3 billing retry, 4 grace period, 5 revoked. */
  status: number;
  transaction?: Record<string, unknown>;
  renewal?: Record<string, unknown>;
};

/** A transaction of the yearly plan, bought for `token`, paid until `expires`. */
export function transaction(expires: number, token: string | null, more: Record<string, unknown> = {}) {
  return {
    transactionId: '2000000000000002',
    originalTransactionId: '2000000000000001',
    bundleId: appStore.bundleId,
    productId: 'dailygoals.plus.yearly',
    type: 'Auto-Renewable Subscription',
    purchaseDate: expires - 365 * DAY,
    expiresDate: expires,
    environment: 'Production',
    ...(token ? { appAccountToken: token } : {}),
    ...more,
  };
}

/** Lifetime's transaction, bought for `token`: a one-time purchase, so it has no end. */
export function lifetime(token: string | null, more: Record<string, unknown> = {}) {
  return {
    transactionId: '2000000000000009',
    originalTransactionId: '2000000000000009',
    bundleId: appStore.bundleId,
    productId: 'dailygoals.plus.lifetime',
    type: 'Non-Consumable',
    environment: 'Production',
    ...(token ? { appAccountToken: token } : {}),
    ...more,
  };
}

/** Apple's answer to Get Transaction Info. */
export const transactionInfo = (transaction: Record<string, unknown>) =>
  Response.json({ signedTransactionInfo: jws(transaction) });

/** Apple's answer to Get All Subscription Statuses. */
export function statuses(...entries: Entry[]): Response {
  return Response.json({
    environment: 'Production',
    bundleId: appStore.bundleId,
    appAppleId: 6837964170,
    data: [
      {
        subscriptionGroupIdentifier: '21000000',
        lastTransactions: entries.map(({ status, transaction = {}, renewal = {} }) => ({
          status,
          originalTransactionId: transaction.originalTransactionId,
          signedTransactionInfo: jws(transaction),
          signedRenewalInfo: jws({ autoRenewStatus: 1, productId: transaction.productId, ...renewal }),
        })),
      },
    ],
  });
}

/** What Apple answers for a transaction it doesn't have. */
export const notFound = () => Response.json({ errorCode: 4040010, errorMessage: 'Transaction id not found.' }, { status: 404 });

export type Call = { url: string; init: RequestInit };

/** The first transaction in an answer about subscriptions; undefined for any other answer. */
async function firstIn(answer: Response): Promise<string | undefined> {
  const body = (await answer.clone().json().catch(() => null)) as {
    data?: { lastTransactions: { signedTransactionInfo: string }[] }[];
  } | null;
  return body?.data?.[0]?.lastTransactions[0]?.signedTransactionInfo;
}

/**
 * A stand-in for Apple: answers each call with the next of `answers`, and records what it was asked. Asked about a
 * transaction when an answer about subscriptions is next, it answers with that one's and keeps the answer for the
 * question about subscriptions that follows.
 */
export function fakeApple(...answers: (Response | Error)[]) {
  const calls: Call[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = answers[0];
    const signedTransactionInfo =
      url.includes('/transactions/') && next instanceof Response ? await firstIn(next) : undefined;
    if (signedTransactionInfo) return Response.json({ signedTransactionInfo });
    const answer = answers.shift();
    if (!answer) throw new Error('Apple was asked more than expected');
    if (answer instanceof Error) throw answer;
    return answer;
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}
