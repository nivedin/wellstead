/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, beforeEach, describe, it, mock } from 'node:test';

type Answer = { actionIdentifier: string; notification: { date: number; request: { identifier: string } } };

// The phone's notifications, which only exist on a phone.
let listeners: ((answer: Answer) => void)[] = [];
let last: Answer | null = null;
mock.module('expo-notifications', {
  exports: {
    addNotificationResponseReceivedListener: (listener: (answer: Answer) => void) => {
      listeners.push(listener);
      return { remove: () => (listeners = listeners.filter((l) => l !== listener)) };
    },
    getLastNotificationResponse: () => last,
    clearLastNotificationResponse: () => (last = null),
  },
});

let onAnswer: (on: (answer: Answer) => (() => void) | null) => () => void;
before(async () => {
  ({ onAnswer } = (await import('./notification-answers')) as unknown as { onAnswer: typeof onAnswer });
});

let day = 0;
/** One notification a test: what's been acted on is kept for as long as the app runs. */
beforeEach(() => {
  listeners = [];
  last = null;
  day += 1000;
});
const answer = (actionIdentifier: string, at = 0, identifier = 'water-0'): Answer => ({
  actionIdentifier,
  notification: { date: day + at, request: { identifier } },
});

describe('answers to notifications', () => {
  it('are acted on once, however often they arrive', () => {
    let glasses = 0;
    last = answer('glass');
    const stop = onAnswer(({ actionIdentifier }) => (actionIdentifier === 'glass' ? () => glasses++ : null));
    assert.equal(glasses, 1);
    assert.equal(last, null);
    listeners[0](answer('glass'));
    assert.equal(glasses, 1);
    // The next time that one's shown, and another of them, are answers of their own.
    listeners[0](answer('glass', 2));
    listeners[0](answer('glass', 0, 'water-1'));
    assert.equal(glasses, 3);
    stop();
    assert.equal(listeners.length, 0);
  });

  it('are left to whoever they’re for', () => {
    last = answer('yes', 0, 'protein-1');
    onAnswer(({ actionIdentifier }) => (actionIdentifier === 'glass' ? () => assert.fail() : null));
    assert.notEqual(last, null);
    let said = '';
    onAnswer(({ actionIdentifier, notification }) => (notification.request.identifier.startsWith('protein-') ? () => (said = actionIdentifier) : null));
    assert.equal(said, 'yes');
  });
});
