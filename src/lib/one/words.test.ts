/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { SetTag, SetValues } from '@/db/types';

import {
  gainOn,
  heroOf,
  heroText,
  logTitle,
  setName,
  setTitle,
  spokenTime,
  spokenValues,
  totalGain,
  totalsOf,
  wholeWeight,
} from './words';

const sets = (...tags: SetTag[]) => tags.map((tag, i) => ({ id: String(i), tag }));
const values = (weight_kg: number | null, reps: number | null, seconds: number | null = null): SetValues => ({ weight_kg, reps, seconds });
const barbell = { kind: 'weight_reps', equipment: 'barbell' } as const;
const pullUp = { kind: 'bodyweight_reps', equipment: 'bodyweight' } as const;
const assisted = { kind: 'bodyweight_reps', equipment: 'machine' } as const;
const plank = { kind: 'duration', equipment: 'bodyweight' } as const;

describe('setTitle', () => {
  it('counts working sets apart from warm-ups', () => {
    const list = sets('warmup', 'warmup', 'normal', 'normal', 'drop', 'failure');
    assert.deepEqual(
      list.map((set) => setTitle(list, set)),
      ['Warm-up 1 of 2', 'Warm-up 2 of 2', 'Set 1 of 4', 'Set 2 of 4', 'Drop Set', 'Set 4 of 4'],
    );
    const one = sets('warmup', 'normal');
    assert.equal(setTitle(one, one[0]), 'Warm-up');
  });
});

describe('setName', () => {
  it('leaves out how many there are', () => {
    const list = sets('warmup', 'warmup', 'normal', 'drop', 'failure');
    assert.deepEqual(
      list.map((set) => setName(list, set)),
      ['Warm-up 1', 'Warm-up 2', 'Set 1', 'Drop Set', 'Set 3'],
    );
    const one = sets('warmup', 'normal');
    assert.equal(setName(one, one[0]), 'Warm-up');
  });
});

describe('logTitle', () => {
  it('names the partner that comes straight after', () => {
    const list = sets('normal', 'normal');
    assert.equal(logTitle(list, list[1]), 'Log Set 2 of 2');
    assert.equal(logTitle(list, list[0], 'Triceps Pushdown (Cable)'), 'Log, Then Triceps Pushdown');
  });
});

describe('heroText', () => {
  it('is the weight, the reps or the time', () => {
    assert.deepEqual(heroText('weight', values(82.5, 8), barbell, 'kg'), { figures: '82.5', word: 'kg', known: true });
    assert.deepEqual(heroText('weight', values(null, 8), barbell, 'kg'), { figures: '0', word: 'kg', known: false });
    assert.deepEqual(heroText('reps', values(null, 1), pullUp, 'kg'), { figures: '1', word: 'rep', known: true });
    assert.deepEqual(heroText('reps', values(null, null), pullUp, 'kg'), { figures: '0', word: 'reps', known: false });
    assert.deepEqual(heroText('time', values(null, null, 90), plank, 'kg'), { figures: '1:30', word: '', known: true });
  });

  it('signs weight added to the body and taken off it', () => {
    assert.equal(heroText('weight', values(10, 8), pullUp, 'kg').figures, '+10');
    assert.equal(heroText('weight', values(0, 8), pullUp, 'kg').figures, '0');
    assert.equal(heroText('weight', values(-20, 8), assisted, 'kg').figures, '−20');
    assert.equal(heroText('weight', values(102.0582832, 5), barbell, 'lb').figures, '225');
  });

  it('is the weight only where the set has one', () => {
    assert.equal(heroOf('weight_reps', true), 'weight');
    assert.equal(heroOf('bodyweight_reps', false), 'reps');
    assert.equal(heroOf('bodyweight_reps', true), 'weight');
    assert.equal(heroOf('duration', false), 'time');
  });
});

describe('gainOn', () => {
  it('compares the weight first, then the reps', () => {
    assert.deepEqual(gainOn(values(77.5, 8), values(80, 7), 'weight_reps', 'kg'), { better: true, text: '+2.5 kg' });
    assert.deepEqual(gainOn(values(80, 8), values(77.5, 9), 'weight_reps', 'kg'), { better: false, text: '−2.5 kg' });
    assert.deepEqual(gainOn(values(80, 8), values(80, 9), 'weight_reps', 'kg'), { better: true, text: '+1 rep' });
    assert.deepEqual(gainOn(values(80, 8), values(80, 6), 'weight_reps', 'kg'), { better: false, text: '−2 reps' });
    assert.equal(gainOn(values(80, 8), values(80, 8), 'weight_reps', 'kg'), null);
  });

  it('says nothing before there are reps, or a time', () => {
    assert.equal(gainOn(values(80, 8), values(100, null), 'weight_reps', 'kg'), null);
    assert.equal(gainOn(values(null, null, 55), values(null, null), 'duration', 'kg'), null);
  });

  it('counts less help as more', () => {
    assert.deepEqual(gainOn(values(-20, 8), values(-15, 8), 'bodyweight_reps', 'kg'), { better: true, text: '+5 kg' });
  });

  it('compares pounds as pounds', () => {
    const lb = (n: number) => n * 0.45359237;
    assert.deepEqual(gainOn(values(lb(180), 5), values(lb(185), 5), 'weight_reps', 'lb'), { better: true, text: '+5 lb' });
    assert.equal(gainOn(values(lb(185), 5), values(83.9146, 5), 'weight_reps', 'lb'), null);
  });

  it('compares times in seconds', () => {
    assert.deepEqual(gainOn(values(null, null, 55), values(null, null, 62), 'duration', 'kg'), { better: true, text: '+7 s' });
  });
});

describe('totals', () => {
  const minute = 60_000;
  const workout = (done: [SetTag, number, number, boolean][]) =>
    ({
      started_at: 0,
      ended_at: null,
      exercises: [{ sets: done.map(([tag, weight_kg, reps, checked]) => ({ tag, weight_kg, reps, completed_at: checked ? 1 : null })) }],
    }) as unknown as Parameters<typeof totalsOf>[0];

  it('counts what was checked, warm-ups only among the sets', () => {
    const totals = totalsOf(workout([['warmup', 40, 8, true], ['normal', 80, 10, true], ['normal', 80, 10, false]]), 48 * minute);
    assert.deepEqual(totals, { volumeKg: 800, minutes: 48, sets: 2 });
  });

  it('compares in whole units', () => {
    const at = (volumeKg: number) => ({ volumeKg, minutes: 1, sets: 1 });
    assert.equal(wholeWeight(6240, 'kg'), '6,240');
    assert.deepEqual(totalGain(at(5920), at(6240), 'kg'), { better: true, text: '+320 kg' });
    assert.deepEqual(totalGain(at(6240), at(5000), 'kg'), { better: false, text: '−1,240 kg' });
    assert.equal(totalGain(at(5920.2), at(5920.4), 'kg'), null);
  });
});

describe('what a screen reader says', () => {
  it('spells out the units', () => {
    assert.equal(spokenValues(values(80, 8), 'weight_reps', 'kg'), '80 kilograms, 8 reps');
    assert.equal(spokenValues(values(-20, 1), 'bodyweight_reps', 'kg'), 'minus 20 kilograms, 1 rep');
    assert.equal(spokenValues(values(null, 12), 'bodyweight_reps', 'lb'), '12 reps');
    assert.equal(spokenValues(values(null, null, 90), 'duration', 'kg'), '1 minute 30 seconds');
    assert.equal(spokenTime(120), '2 minutes');
    assert.equal(spokenTime(0), '0 seconds');
  });
});
