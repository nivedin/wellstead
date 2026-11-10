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
