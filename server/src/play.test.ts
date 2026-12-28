import assert from 'node:assert/strict';
import { describe, mock, test } from 'node:test';

import { createLocalJWKSet, exportJWK, generateKeyPair, jwtVerify, SignJWT, type JWK } from 'jose';

import { FOREVER } from '../../src/lib/plus-protocol';
import { fromPlay, lifetimeOf, notifiedToken, PACKAGE, playBilling, playConfig, subscriptionOf } from './play';
import { TEST_LIFETIME } from './plus';
import {
  accessToken,
  answer,
  DAY,
  fakeGoogle,
  lifetimeV2,
  notFound,
  play,
  PURCHASE,
  push,
  serviceAccount,
  serviceAccountJson,
  subscriptionV2,
} from './test-play';

const NOW = Date.UTC(2026, 11, 15, 12);
const TOKEN = '0f8fad5b-d9cb-469f-a165-70867728950e';
const LIFETIME_LOOKUP = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}/purchases/productsv2/tokens/${PURCHASE}`;
const LOOKUP = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}/purchases/subscriptionsv2/tokens/${PURCHASE}`;

const lookUp = (google: ReturnType<typeof fakeGoogle>, token = PURCHASE, now = NOW) =>
  playBilling(play, { fetcher: google.fetcher }).lookUp(token, now);

describe('playConfig', () => {
  test('reads the service account’s JSON key', () => {
    assert.deepEqual(playConfig({ PLAY_SERVICE_ACCOUNT: `\n${serviceAccountJson}\n` }), play);
  });

  test('null while the key isn’t set, or isn’t one', () => {
    const errors = mock.method(console, 'error', () => {});
    try {
      assert.equal(playConfig({}), null);
      assert.equal(playConfig({ PLAY_SERVICE_ACCOUNT: ' ' }), null);
      assert.equal(playConfig({ PLAY_SERVICE_ACCOUNT: '{"client_email": "x@y"' }), null);
      assert.equal(playConfig({ PLAY_SERVICE_ACCOUNT: '{"type": "authorized_user"}' }), null);
      assert.deepEqual(
        errors.mock.calls.map((c) => c.arguments[0]),
        ['Google Play key unreadable', 'Google Play key unreadable'],
      );
    } finally {
      errors.mock.restore();
    }
  });
});

describe('subscriptionOf', () => {
  test('an active subscription, bought for an account', () => {
    assert.deepEqual(subscriptionOf(subscriptionV2(NOW + 300 * DAY, TOKEN.toUpperCase()), PURCHASE, NOW), {
      store: 'google',
      id: PURCHASE,
      product: 'dailygoals.plus.yearly',
      environment: 'Production',
      accountToken: TOKEN,
      replaces: null,
      activeUntil: NOW + 300 * DAY,
      renews: true,
      unacknowledged: false,
      receipt: PURCHASE,
    });
  });

  test('a grace period runs to the end Google moved it to; a cancelled one to the end of what was paid for', () => {
    const grace = subscriptionV2(NOW + 3 * DAY, TOKEN, { subscriptionState: 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD' });
    assert.equal(subscriptionOf(grace, PURCHASE, NOW)?.activeUntil, NOW + 3 * DAY);
    const cancelled = subscriptionV2(NOW + 20 * DAY, TOKEN, { subscriptionState: 'SUBSCRIPTION_STATE_CANCELED' });
    cancelled.lineItems[0].autoRenewingPlan.autoRenewEnabled = false;
    assert.deepEqual(
      [subscriptionOf(cancelled, PURCHASE, NOW)?.activeUntil, subscriptionOf(cancelled, PURCHASE, NOW)?.renews],
      [NOW + 20 * DAY, false],
    );
  });

  test('on hold, paused, refunded or waiting for payment, it gives nothing now', () => {
    const states = { ON_HOLD: NOW - DAY, PAUSED: NOW - DAY, EXPIRED: NOW + 200 * DAY };
    for (const [state, expires] of Object.entries(states)) {
      const body = subscriptionV2(expires, TOKEN, { subscriptionState: `SUBSCRIPTION_STATE_${state}` });
      assert.equal(subscriptionOf(body, PURCHASE, NOW)!.activeUntil <= NOW, true, state);
    }
    // On hold it may yet renew, so it's asked about again.
    const hold = subscriptionV2(NOW - DAY, TOKEN, { subscriptionState: 'SUBSCRIPTION_STATE_ON_HOLD' });
    assert.deepEqual(
      [subscriptionOf(hold, PURCHASE, NOW)?.activeUntil, subscriptionOf(hold, PURCHASE, NOW)?.renews],
      [NOW - DAY, true],
    );
    const pending = subscriptionV2(0, TOKEN, { subscriptionState: 'SUBSCRIPTION_STATE_PENDING' });
    delete (pending.lineItems[0] as { expiryTime?: string }).expiryTime;
    assert.equal(subscriptionOf(pending, PURCHASE, NOW)?.activeUntil, 0);
  });

  test('a licence tester’s purchase is the sandbox’s, and one not yet acknowledged says so', () => {
    const body = subscriptionV2(NOW + DAY, TOKEN, {
      testPurchase: {},
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
    });
    const found = subscriptionOf(body, PURCHASE, NOW);
    assert.deepEqual([found?.environment, found?.unacknowledged], ['Sandbox', true]);
  });

  test('one resubscribed to outside the app names its account and purchase by the one that ran out', () => {
    const body = subscriptionV2(NOW + 30 * DAY, null, {
      outOfAppPurchaseContext: {
        expiredExternalAccountIdentifiers: { obfuscatedExternalAccountId: TOKEN },
        expiredPurchaseToken: 'older-token.AO-J1Oexample',
      },
    });
    const found = subscriptionOf(body, PURCHASE, NOW);
    assert.deepEqual([found?.accountToken, found?.replaces], [TOKEN, 'older-token.AO-J1Oexample']);
    const linked = subscriptionOf(subscriptionV2(NOW + 30 * DAY, null, { linkedPurchaseToken: 'linked.AO-J1O' }), PURCHASE, NOW);
    assert.deepEqual([linked?.accountToken, linked?.replaces], [null, 'linked.AO-J1O']);
  });

  test('the Plus item that runs longest; none when nothing in it is Plus', () => {
    const body = subscriptionV2(NOW + DAY, TOKEN);
    body.lineItems.push({ ...body.lineItems[0], productId: 'dailygoals.plus.monthly', expiryTime: new Date(NOW + 9 * DAY).toISOString() });
    assert.equal(subscriptionOf(body, PURCHASE, NOW)?.product, 'dailygoals.plus.monthly');
    const other = subscriptionV2(NOW + DAY, TOKEN);
    other.lineItems[0].productId = 'some.other.app';
    assert.equal(subscriptionOf(other, PURCHASE, NOW), null);
    assert.equal(subscriptionOf({}, PURCHASE, NOW), null);
    assert.equal(subscriptionOf(null, PURCHASE, NOW), null);
  });
});

describe('lifetimeOf', () => {
  test('paid for, it gives Plus for good', () => {
    assert.deepEqual(lifetimeOf(lifetimeV2(TOKEN.toUpperCase()), PURCHASE), {
      store: 'google',
      id: PURCHASE,
      product: 'dailygoals.plus.lifetime',
      environment: 'Production',
      accountToken: TOKEN,
      replaces: null,
      activeUntil: FOREVER,
      renews: false,
      unacknowledged: false,
      receipt: PURCHASE,
    });
  });

  test('a licence tester’s purchase is the sandbox’s, and one not yet acknowledged says so', () => {
    const body = lifetimeV2(TOKEN, {
      testPurchaseContext: { fopType: 'TEST' },
      purchaseCompletionTime: '2026-12-15T12:00:00.123Z',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
    });
    const found = lifetimeOf(body, PURCHASE);
    assert.deepEqual([found?.environment, found?.unacknowledged], ['Sandbox', true]);
    // Nobody paid for it, so it isn't for good.
    assert.equal(found?.activeUntil, Date.parse('2026-12-15T12:00:00.123Z') + TEST_LIFETIME);
  });

  test('refunded, it gives nothing, whether or not Google took it back', () => {
    const cancelled = lifetimeV2(TOKEN, { purchaseStateContext: { purchaseState: 'CANCELLED' } });
    assert.equal(lifetimeOf(cancelled, PURCHASE)?.activeUntil, 0);
    const refunded = lifetimeV2(TOKEN);
    refunded.productLineItem[0].productOfferDetails.refundableQuantity = 0;
    assert.equal(lifetimeOf(refunded, PURCHASE)?.activeUntil, 0);
  });

  test('none while the payment is pending, for another product, or for what isn’t one', () => {
    assert.equal(lifetimeOf(lifetimeV2(TOKEN, { purchaseStateContext: { purchaseState: 'PENDING' } }), PURCHASE), null);
    const other = lifetimeV2(TOKEN);
    other.productLineItem[0].productId = 'some.other.product';
    assert.equal(lifetimeOf(other, PURCHASE), null);
    assert.equal(lifetimeOf({}, PURCHASE), null);
    assert.equal(lifetimeOf(null, PURCHASE), null);
  });
});

describe('lookUp', () => {
  test('a token Google doesn’t know as a subscription is asked about as a one-time purchase', async () => {
    const google = fakeGoogle(accessToken(), notFound(), answer(lifetimeV2(TOKEN)));
    const found = await lookUp(google);
    assert.equal(typeof found === 'object' && found.product, 'dailygoals.plus.lifetime');
    assert.deepEqual(
      google.calls.slice(1).map((c) => c.url),
      [LOOKUP, LIFETIME_LOOKUP],
    );
  });

  test('trades the service account’s signed claim for an access token, once while it lasts', async () => {
    const google = fakeGoogle(accessToken(), answer(subscriptionV2(NOW + DAY, TOKEN)), answer(subscriptionV2(NOW + DAY, TOKEN)));
    const billing = playBilling(play, { fetcher: google.fetcher });
    assert.equal(typeof (await billing.lookUp(PURCHASE, NOW)), 'object');
    assert.equal(typeof (await billing.lookUp(PURCHASE, NOW + 50 * 60 * 1000)), 'object');
    assert.deepEqual(
      google.calls.map((c) => c.url),
      ['https://oauth2.googleapis.com/token', LOOKUP, LOOKUP],
    );
    const form = new URLSearchParams(String(google.calls[0].init.body));
    assert.equal(form.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
    const { payload, protectedHeader } = await jwtVerify(form.get('assertion') ?? '', serviceAccount.publicKey, {
      issuer: play.email,
      audience: 'https://oauth2.googleapis.com/token',
      currentDate: new Date(NOW),
    });
    assert.equal(payload.scope, 'https://www.googleapis.com/auth/androidpublisher');
    assert.equal(protectedHeader.kid, play.keyId);
    assert.equal(new Headers(google.calls[1].init.headers).get('Authorization'), 'Bearer ya29.access-token');
  });

  test('trades again once the access token is about to run out', async () => {
    const google = fakeGoogle(
      accessToken('first', 3600),
      answer(subscriptionV2(NOW + DAY, TOKEN)),
      accessToken('second', 3600),
      answer(subscriptionV2(NOW + DAY, TOKEN)),
    );
    const billing = playBilling(play, { fetcher: google.fetcher });
    await billing.lookUp(PURCHASE, NOW);
    await billing.lookUp(PURCHASE, NOW + 56 * 60 * 1000);
    assert.equal(new Headers(google.calls[3].init.headers).get('Authorization'), 'Bearer second');
  });

  test('a token Google doesn’t know, another app’s, or one long run out: unknown', async () => {
    for (const status of [400, 404, 410]) {
      const none = () => (status === 404 ? notFound() : new Response('{}', { status }));
      assert.equal(await lookUp(fakeGoogle(accessToken(), none(), none())), 'unknown', String(status));
    }
    assert.equal(await lookUp(fakeGoogle(), 'not a token/../x'), 'unknown');
  });

  test('unavailable when Google can’t be asked, logging only fixed text and the status', async () => {
    const errors = mock.method(console, 'error', () => {});
    try {
      assert.equal(await lookUp(fakeGoogle(new Response('{}', { status: 403 }))), 'unavailable');
      assert.equal(await lookUp(fakeGoogle(accessToken(), new Response('{}', { status: 403 }))), 'unavailable');
      assert.equal(await lookUp(fakeGoogle(accessToken(), new Error('down'), new Error('down'))), 'unavailable');
      assert.equal(await lookUp(fakeGoogle(accessToken(), new Response('{"lineItems": [', { status: 200 }))), 'unavailable');
      assert.equal(await lookUp(fakeGoogle(new Error('down'))), 'unavailable');
      const logged = errors.mock.calls.map((c) => String(c.arguments[0]));
      assert.deepEqual(logged, [
        'Google sign-in for Google Play failed: 403',
        'Google Play lookup failed: 403',
        'Google Play lookup failed: no answer',
        'Google Play lookup failed: answer cut off',
        'Google sign-in for Google Play failed: no answer',
      ]);
      assert.ok(logged.every((line) => !line.includes(PURCHASE) && !line.includes('ya29')));
    } finally {
      errors.mock.restore();
    }
  });

  test('an access token Google no longer takes is traded again next time', async () => {
    const errors = mock.method(console, 'error', () => {});
    try {
      const google = fakeGoogle(
        accessToken('stale'),
        new Response('{}', { status: 401 }),
        accessToken('fresh'),
        answer(subscriptionV2(NOW + DAY, TOKEN)),
      );
      const billing = playBilling(play, { fetcher: google.fetcher });
      assert.equal(await billing.lookUp(PURCHASE, NOW), 'unavailable');
      assert.equal(typeof (await billing.lookUp(PURCHASE, NOW)), 'object');
      assert.equal(new Headers(google.calls[3].init.headers).get('Authorization'), 'Bearer fresh');
    } finally {
      errors.mock.restore();
    }
  });
});

describe('acknowledge', () => {
  test('tells Google the subscription is delivered', async () => {
    const google = fakeGoogle(accessToken(), new Response(null, { status: 204 }));
    const billing = playBilling(play, { fetcher: google.fetcher });
    const subscription = subscriptionOf(subscriptionV2(NOW + DAY, TOKEN), PURCHASE, NOW)!;
    await billing.acknowledge!(subscription, NOW);
    assert.equal(
      google.calls[1].url,
      `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}/purchases/subscriptions/dailygoals.plus.yearly/tokens/${PURCHASE}:acknowledge`,
    );
    assert.equal(google.calls[1].init.method, 'POST');
  });

  test('and Lifetime, as the one-time purchase it is', async () => {
    const google = fakeGoogle(accessToken(), new Response(null, { status: 204 }));
    await playBilling(play, { fetcher: google.fetcher }).acknowledge!(lifetimeOf(lifetimeV2(TOKEN), PURCHASE)!, NOW);
    assert.equal(
      google.calls[1].url,
      `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}/purchases/products/dailygoals.plus.lifetime/tokens/${PURCHASE}:acknowledge`,
    );
  });

  test('never throws', async () => {
    const errors = mock.method(console, 'error', () => {});
    try {
      const subscription = subscriptionOf(subscriptionV2(NOW + DAY, TOKEN), PURCHASE, NOW)!;
      const refused = playBilling(play, { fetcher: fakeGoogle(accessToken(), new Response('{}', { status: 403 })).fetcher });
      await refused.acknowledge!(subscription, NOW);
      const down = playBilling(play, { fetcher: fakeGoogle(accessToken(), new Error('down')).fetcher });
      await down.acknowledge!(subscription, NOW);
      assert.deepEqual(
        errors.mock.calls.map((c) => c.arguments[0]),
        ['Google Play acknowledgement failed: 403', 'Google Play acknowledgement failed: no answer'],
      );
    } finally {
      errors.mock.restore();
    }
  });
});

describe('fromPlay', async () => {
  const google = await generateKeyPair('RS256');
  const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(google.publicKey)), kid: 'google-1', alg: 'RS256' } as JWK] });
  const ENDPOINT = 'https://dailygoals-api.nivedinp.workers.dev/play/notifications';
  const pushToken = (claims: Record<string, unknown> = {}, { audience = ENDPOINT, issuer = 'https://accounts.google.com' } = {}) =>
    new SignJWT({ email: play.email, email_verified: true, ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'google-1' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt(Math.floor(NOW / 1000))
      .setExpirationTime(Math.floor(NOW / 1000) + 3600)
      .sign(google.privateKey);
  const check = async (authorization: string | null) => fromPlay(authorization, ENDPOINT, play, keys, NOW);

  test('Google’s token for this endpoint, as the service account', async () => {
    assert.equal(await check(`Bearer ${await pushToken()}`), true);
    assert.equal(await check(`Bearer ${await pushToken({}, { issuer: 'accounts.google.com' })}`), true);
  });

  test('refuses any other', async () => {
    assert.equal(await check(null), false);
    assert.equal(await check('Bearer'), false);
    assert.equal(await check(`Bearer ${await pushToken({}, { audience: 'https://example.com/push' })}`), false);
    assert.equal(await check(`Bearer ${await pushToken({}, { issuer: 'https://evil.example' })}`), false);
    assert.equal(await check(`Bearer ${await pushToken({ email: 'someone@else.iam.gserviceaccount.com' })}`), false);
    assert.equal(await check(`Bearer ${await pushToken({ email_verified: false })}`), false);
    const forged = await generateKeyPair('RS256');
    const token = await new SignJWT({ email: play.email, email_verified: true })
      .setProtectedHeader({ alg: 'RS256', kid: 'google-1' })
      .setIssuer('https://accounts.google.com')
      .setAudience(ENDPOINT)
      .setExpirationTime(Math.floor(NOW / 1000) + 3600)
      .sign(forged.privateKey);
    assert.equal(await check(`Bearer ${token}`), false);
    assert.equal(await fromPlay(`Bearer ${await pushToken()}`, ENDPOINT, play, keys, NOW + 2 * 60 * 60 * 1000), false);
  });
});

describe('notifiedToken', () => {
  test('the purchase a subscription’s news, or a refund, is about', () => {
    const news = { subscriptionNotification: { version: '1.0', notificationType: 3, purchaseToken: PURCHASE } };
    assert.equal(notifiedToken(push(news)), PURCHASE);
    const refund = { voidedPurchaseNotification: { purchaseToken: PURCHASE, orderId: 'GPA.1', productType: 1, refundType: 1 } };
    assert.equal(notifiedToken(push(refund)), PURCHASE);
    const once = { oneTimeProductNotification: { version: '1.0', notificationType: 1, purchaseToken: PURCHASE, sku: 'dailygoals.plus.lifetime' } };
    assert.equal(notifiedToken(push(once)), PURCHASE);
  });

  test('none for Google’s test, another app’s, or what isn’t a notification', () => {
    assert.equal(notifiedToken(push({ testNotification: { version: '1.0' } })), null);
    const other = { packageName: 'com.example.other', subscriptionNotification: { purchaseToken: PURCHASE } };
    assert.equal(notifiedToken(push(other)), null);
    assert.equal(notifiedToken({ message: { data: '!!not base64' } }), null);
    assert.equal(notifiedToken({ message: { data: Buffer.from('not json').toString('base64') } }), null);
    assert.equal(notifiedToken(null), null);
  });
});
