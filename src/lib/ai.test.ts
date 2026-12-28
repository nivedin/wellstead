/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, beforeEach, describe, it, mock } from 'node:test';

import type { Db } from '../db/types';
import type { ProgramRequest } from './ai-protocol';

/** The phone: the app in front or put away, and whoever listens for that. */
const phone = { state: 'active', listeners: new Set<(state: string) => void>() };
const turn = (state: string) => {
  phone.state = state;
  phone.listeners.forEach((heard) => heard(state));
};
mock.module('react-native', {
  exports: {
    AppState: {
      get currentState() {
        return phone.state;
      },
      addEventListener: (_: string, heard: (state: string) => void) => {
        phone.listeners.add(heard);
        return { remove: () => phone.listeners.delete(heard) };
      },
    },
  },
});

/** The server: what it answers each time it's asked, and how often it was; and how often the phone synced. */
let answers: (() => Promise<unknown>)[] = [];
let asked = 0;
let synced = 0;
class ApiError extends Error {
  constructor(readonly status: number) {
    super(String(status));
  }
}
mock.module('./account', {
  exports: {
    ApiError,
    callAsAccount: () => answers[asked++](),
    requestSync: async () => void synced++,
  },
});

let ai: typeof import('./ai');
before(async () => {
  ai = await import('./ai');
});

const request: ProgramRequest = {
  goal: 'muscle',
  days: 2,
  experience: 'beginner',
  exercises: [{ name: 'Squat (Barbell)', muscle: 'quads', equipment: 'barbell', kind: 'weight_reps' }],
};
const program = {
  name: 'Full Body',
  workouts: [{ name: 'Full Body', exercises: [{ exercise: 0, sets: 3, reps: 5, seconds: null, rest_seconds: 180 }] }],
  week: [
    { weekday: 1, workout: 0 },
    { weekday: 4, workout: 0 },
  ],
};
const comes = async () => program;
const lost = async () => {
  throw new TypeError('Network request failed');
};
/** iOS lets the app go, and its request with it. */
const putAway = async () => {
  turn('background');
  return lost();
};

beforeEach(() => {
  phone.state = 'active';
  phone.listeners.clear();
  answers = [];
  asked = 0;
  synced = 0;
});

describe('asking the AI', () => {
  it('asks again once the app is back, when it was put away before an answer came', async () => {
    answers = [putAway, comes];
    const asking = ai.requestProgram(request);
    await new Promise((done) => setTimeout(done, 5));
    assert.equal(asked, 1);
    turn('active');
    assert.equal((await asking).name, 'Full Body');
    assert.equal(asked, 2);
    assert.equal(phone.listeners.size, 0);
  });

  it('says so when no answer came with the app in front, or the second time', async () => {
    answers = [lost];
    await assert.rejects(ai.requestProgram(request), TypeError);
    assert.equal(asked, 1);

    answers = [comes, putAway, lost];
    const asking = ai.requestProgram(request);
    await new Promise((done) => setTimeout(done, 5));
    turn('active');
    await assert.rejects(asking, TypeError);
    assert.equal(asked, 3);
  });

  it('takes the server’s word for having none, put away or not', async () => {
    answers = [
      async () => {
        turn('background');
        throw new ApiError(502);
      },
    ];
    await assert.rejects(ai.requestProgram(request), ApiError);
    assert.equal(asked, 1);
  });
});

describe('what went wrong', () => {
  const db = {} as Db;

  it('is that the server had no answer, or that none came', async () => {
    assert.equal(await ai.aiFailure(db, new ApiError(502)), 'answered');
    assert.equal(await ai.aiFailure(db, new TypeError('Network request failed')), 'silent');
    assert.equal(synced, 0);
  });

  it('is nothing to say when this phone was signed out from another: syncing finds that out', async () => {
    assert.equal(await ai.aiFailure(db, new ApiError(401)), null);
    assert.equal(synced, 1);
  });
});
