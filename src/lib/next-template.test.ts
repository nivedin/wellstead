/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { nextTemplate } from './next-template';

const day = 86_400_000;
const now = 100 * day;
const old = 0;
const t = (id: string, created_at = old) => ({ id, created_at });

describe('nextTemplate', () => {
  it('picks the template done longest ago in the rotation', () => {
    const templates = [t('push'), t('pull'), t('legs')];
    const lastDone = new Map([
      ['push', now - 3 * day],
      ['pull', now - 2 * day],
      ['legs', now - 1 * day],
    ]);
    assert.equal(nextTemplate(templates, lastDone, now)?.id, 'push');
  });

  it('puts a new template first, but skips ones untouched for a month', () => {
    const templates = [t('abandoned'), t('push'), t('legs', now - 5 * day)];
    const lastDone = new Map([
      ['abandoned', now - 60 * day],
      ['push', now - 1 * day],
    ]);
    assert.equal(nextTemplate(templates, lastDone, now)?.id, 'legs');
    assert.equal(nextTemplate(templates.slice(0, 2), lastDone, now)?.id, 'push');
  });

  it('falls back to the first template, or none', () => {
    assert.equal(nextTemplate([t('a'), t('b')], new Map(), now)?.id, 'a');
    assert.equal(nextTemplate([], new Map(), now), null);
  });
});
