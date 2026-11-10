/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { getPlannedNames, setScheduleDay } from './schedule';
import { deleteTemplate, listTemplates, newTemplateDraft, saveTemplate } from './templates';
import { openTestDb } from './test-db';
import type { Db } from './types';

async function templates(db: Db) {
  for (const name of ['Push', 'Legs']) await saveTemplate(db, { ...newTemplateDraft(), name });
  const all = await listTemplates(db);
  return { push: all.find((t) => t.name === 'Push')!, legs: all.find((t) => t.name === 'Legs')! };
}

describe('planned names', () => {
  it('names each planned day by its template, as it is called now', async () => {
    const db = await openTestDb();
    const { push, legs } = await templates(db);
    await setScheduleDay(db, 1, push.id);
    await setScheduleDay(db, 4, legs.id);
    await setScheduleDay(db, 4, push.id);
    await setScheduleDay(db, 6, legs.id);
    assert.deepEqual([...(await getPlannedNames(db))].sort(), [
      [1, 'Push'],
      [4, 'Push'],
      [6, 'Legs'],
    ]);
  });

  it('rests on a day whose template was deleted, or cleared', async () => {
    const db = await openTestDb();
    const { push, legs } = await templates(db);
    await setScheduleDay(db, 1, push.id);
    await setScheduleDay(db, 2, legs.id);
    await setScheduleDay(db, 3, legs.id);
    await deleteTemplate(db, push.id);
    await setScheduleDay(db, 3, null);
    assert.deepEqual([...(await getPlannedNames(db))], [[2, 'Legs']]);
  });
});
