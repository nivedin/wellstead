/// <reference types="node" />
import { exportPKCS8, generateKeyPair } from 'jose';

import { PACKAGE, type PlayConfig } from './play';

/** Stand-ins for Google's token endpoint and the Google Play Developer API, for tests. */

export const serviceAccount = await generateKeyPair('RS256', { extractable: true });

export const play: PlayConfig = {
  email: 'wellstead-play@wellstead-123.iam.gserviceaccount.com',
  key: await exportPKCS8(serviceAccount.privateKey),
  keyId: 'b4a1c0ffee',
};

/** The service account's JSON key, as Google Cloud gives it. */
export const serviceAccountJson = JSON.stringify({
  type: 'service_account',
  project_id: 'wellstead-123',
  private_key_id: play.keyId,
  private_key: play.key,
  client_email: play.email,
  client_id: '1234567890',
  token_uri: 'https://oauth2.googleapis.com/token',
});

export const DAY = 24 * 60 * 60 * 1000;
export const PURCHASE = 'kfhgbnmlpoaodoajmfiahfom.AO-J1OzQ_example-Purchase_Token-0123456789abcdefghijklmnop';

const rfc3339 = (at: number) => new Date(at).toISOString();

/** Google's answer to subscriptionsv2.get: the yearly plan, active until `expires`, bought for `token`. */
export function subscriptionV2(expires: number, token: string | null, more: Record<string, unknown> = {}) {
  return {
    kind: 'androidpublisher#subscriptionPurchaseV2',
    regionCode: 'US',
    startTime: rfc3339(expires - 365 * DAY),
    subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
    acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
    lineItems: [
      {
        productId: 'dailygoals.plus.yearly',
        expiryTime: rfc3339(expires),
        autoRenewingPlan: { autoRenewEnabled: true },
        offerDetails: { basePlanId: 'yearly' },
        latestSuccessfulOrderId: 'GPA.3345-1234-5678-90123',
      },
    ],
    ...(token ? { externalAccountIdentifiers: { obfuscatedExternalAccountId: token } } : {}),
    ...more,
  };
}

/** Google's answer to productsv2.getproductpurchasev2: Lifetime, bought for `token`. */
export function lifetimeV2(token: string | null, more: Record<string, unknown> = {}) {
  return {
    kind: 'androidpublisher#productPurchaseV2',
    regionCode: 'US',
    productLineItem: [
      {
        productId: 'dailygoals.plus.lifetime',
        productOfferDetails: { quantity: 1, refundableQuantity: 1, consumptionState: 'CONSUMPTION_STATE_YET_TO_BE_CONSUMED' },
      },
    ],
    purchaseStateContext: { purchaseState: 'PURCHASED' },
    orderId: 'GPA.3345-1234-5678-90124',
    acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
    ...(token ? { obfuscatedExternalAccountId: token } : {}),
    ...more,
  };
}

export const answer = (body: object) => Response.json(body);

/** Google's answer for a token it doesn't know. */
export const notFound = () =>
  Response.json({ error: { code: 404, message: 'The purchase token was not found.', status: 'NOT_FOUND' } }, { status: 404 });

/** Google's token endpoint, trading the signed claim for an access token. */
export const accessToken = (token = 'ya29.access-token', lasts = 3599) =>
  Response.json({ access_token: token, expires_in: lasts, token_type: 'Bearer' });

export type Call = { url: string; init: RequestInit };

/** A stand-in for Google: answers each call with the next of `answers`, and records what it was asked. */
export function fakeGoogle(...answers: (Response | Error)[]) {
  const calls: Call[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = answers.shift();
    if (!next) throw new Error('Google was asked more than expected');
    if (next instanceof Error) throw next;
    return next;
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

/** A Pub/Sub push of a real-time developer notification. */
export function push(notification: object) {
  return {
    message: {
      data: Buffer.from(JSON.stringify({ version: '1.0', packageName: PACKAGE, eventTimeMillis: '1765800000000', ...notification })).toString(
        'base64',
      ),
      messageId: '136969346945',
      publishTime: '2026-12-15T12:00:00.000Z',
    },
    subscription: 'projects/wellstead-123/subscriptions/play-notifications',
  };
}
