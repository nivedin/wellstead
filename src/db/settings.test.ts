/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { toDisplayWater } from '../lib/units';

import { getSettings, setUnit, updateSetting } from './settings';
import { openTestDb } from './test-db';

describe('setUnit', () => {
  it('moves the water goal to one offered in the new unit, and back', async () => {
    const db = await openTestDb();
    await setUnit(db, 'lb');
    let settings = await getSettings(db);
    assert.equal(settings.unit, 'lb');
    assert.equal(toDisplayWater(settings.water_goal_ml, 'lb'), 80);

    await setUnit(db, 'kg');
    settings = await getSettings(db);
    assert.equal(settings.unit, 'kg');
    assert.equal(settings.water_goal_ml, 2500);
  });

  it('leaves a goal that is already offered', async () => {
    const db = await openTestDb();
    await updateSetting(db, 'water_goal_ml', 3000);
    await setUnit(db, 'kg');
    assert.equal((await getSettings(db)).water_goal_ml, 3000);
  });
});

describe('workout_view', () => {
  it('is the table until another is chosen, and stays as chosen', async () => {
    const db = await openTestDb();
    assert.equal((await getSettings(db)).workout_view, 'table');
    await updateSetting(db, 'workout_view', 'one');
    assert.equal((await getSettings(db)).workout_view, 'one');
  });

  it('is the table when what is stored is a view this version does not have', async () => {
    const db = await openTestDb();
    await db.runAsync("INSERT INTO setting (key, value, updated_at) VALUES ('workout_view', 'carousel', 1)");
    assert.equal((await getSettings(db)).workout_view, 'table');
  });
});
