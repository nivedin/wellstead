/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { howOf, inBrackets, namesWithoutEquipment, withoutEquipment } from './labels';

describe('labels', () => {
  it('drops the equipment from an exercise name', () => {
    assert.equal(withoutEquipment('Bench Press (Barbell)'), 'Bench Press');
    assert.equal(withoutEquipment('Pull Up'), 'Pull Up');
  });

  it('says what tells two exercises of one name apart', () => {
    assert.equal(inBrackets('Chin-Up (Weighted)'), 'Weighted');
    assert.equal(inBrackets('Chin-Up'), null);
    assert.equal(howOf({ name: 'Chin-Up (Weighted)', equipment: 'bodyweight' }), 'Weighted');
    assert.equal(howOf({ name: 'Chin-Up', equipment: 'bodyweight' }), 'Bodyweight');
    assert.equal(howOf({ name: 'Bench Press (Smith Machine)', equipment: 'machine' }), 'Smith Machine');
  });

  it('drops the equipment from each name in a list, or gives null for none', () => {
    assert.equal(namesWithoutEquipment('Bench Press (Barbell), Overhead Press (Barbell), Plank'), 'Bench Press, Overhead Press, Plank');
    assert.equal(namesWithoutEquipment(''), null);
    assert.equal(namesWithoutEquipment(null), null);
    assert.equal(namesWithoutEquipment(undefined), null);
  });
});
