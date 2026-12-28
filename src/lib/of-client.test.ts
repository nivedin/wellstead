/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { belongsTo } from '@/db/owner';
import type { Db } from '@/db/types';

import { clientOn, ofClient } from './of-client';

describe('ofClient', () => {
  it('opens a page about whoever the database is of', () => {
    const [own, maya] = [{} as Db, {} as Db];
    belongsTo(maya, 'maya', own);
    assert.deepEqual(ofClient(maya), { client: 'maya' });
    assert.deepEqual(ofClient(own), {});
  });
});

describe('clientOn', () => {
  it('is the client in a page’s params', () => {
    assert.equal(clientOn({ name: 'workout', params: { client: 'maya' } }), 'maya');
    assert.equal(clientOn({ name: '[client]', params: { client: 'maya' } }), 'maya');
    assert.equal(clientOn({ name: 'exercise/[id]', params: { id: 'squat' } }), null);
    assert.equal(clientOn({ name: 'settings' }), null);
  });

  // The router put the client who'd just been added on the tabs as well, and Today was theirs.
  it('leaves the tabs the trainer’s own, whoever’s page is open in them', () => {
    assert.equal(clientOn({ name: '(tabs)', params: { client: 'maya' } }), null);
    assert.equal(clientOn({ name: 'index', params: { client: 'maya' } }), null);
  });
});
