/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { entryText, pressKey, startEntry, stepEntry, type Entry, type FieldKind, type Key } from './keypad';

const type = (kind: FieldKind, start: string, keys: Key[]) =>
  keys.reduce((entry: Entry, key) => pressKey(kind, entry, key), startEntry(kind, start));

describe('keypad', () => {
  it('replaces the value with the first key, then appends', () => {
    assert.equal(type('weight', '60', ['7', '2', '.', '5']).text, '72.5');
    assert.equal(type('reps', '8', ['1', '0']).text, '10');
  });

  it('backspace clears a fresh value, like selected text, then deletes one character', () => {
    assert.equal(type('weight', '62.5', ['back']).text, '');
    assert.equal(type('weight', '', ['6', '2', 'back']).text, '6');
  });

  it('keeps weights to one point and two decimals, and reps whole', () => {
    assert.equal(type('weight', '', ['.', '5']).text, '0.5');
    assert.equal(type('weight', '', ['1', '.', '2', '5', '7', '.']).text, '1.25');
    assert.equal(type('reps', '', ['1', '.', '2']).text, '12');
    assert.equal(type('reps', '', ['0', '5']).text, '5');
    assert.equal(type('reps', '', ['1', '2', '3', '4']).text, '123');
  });

  it('fills time from the right', () => {
    const entry = type('time', '', ['1', '3', '0']);
    assert.equal(entryText('time', entry.text), '1:30');
    assert.equal(entryText('time', type('time', '', ['4', '5']).text), '0:45');
    assert.equal(startEntry('time', '1:30').text, '130');
    assert.equal(entryText('time', type('time', '1:30', ['back']).text), '');
  });

  it('steps weight by 2.5 kg or 5 lb, reps by 1, time by 5 s, from last time when empty', () => {
    const empty = { text: '', fresh: true };
    assert.equal(stepEntry('weight', { text: '60', fresh: true }, '', 1, 'kg').text, '62.5');
    assert.equal(stepEntry('weight', { text: '135', fresh: true }, '', -1, 'lb').text, '130');
    assert.equal(stepEntry('weight', empty, '50', 1, 'kg').text, '52.5');
    assert.equal(stepEntry('reps', empty, '', 1, 'kg').text, '1');
    assert.equal(stepEntry('reps', { text: '0', fresh: false }, '', -1, 'kg').text, '0');
    assert.equal(entryText('time', stepEntry('time', { text: '130', fresh: true }, '', 1, 'kg').text), '1:35');
    assert.equal(entryText('time', stepEntry('time', { text: '100', fresh: true }, '', -1, 'kg').text), '0:55');
  });

  it('steps to the next multiple, not by a whole step from an odd value', () => {
    const at = (text: string) => ({ text, fresh: true });
    assert.equal(stepEntry('weight', at('137.8'), '', 1, 'lb').text, '140');
    assert.equal(stepEntry('weight', at('137.8'), '', -1, 'lb').text, '135');
    assert.equal(stepEntry('weight', at('61'), '', 1, 'kg').text, '62.5');
    assert.equal(stepEntry('weight', at('61'), '', -1, 'kg').text, '60');
    assert.equal(stepEntry('weight', at('1'), '', -1, 'kg').text, '0');
    assert.equal(stepEntry('weight', at('-1'), '', 1, 'kg', true).text, '0');
    assert.equal(stepEntry('weight', at('-1'), '', -1, 'kg', true).text, '-2.5');
    assert.equal(entryText('time', stepEntry('time', at('132'), '', 1, 'kg').text), '1:35');
    assert.equal(entryText('time', stepEntry('time', at('132'), '', -1, 'kg').text), '1:30');
  });

  it('lets only bodyweight added weight go below zero', () => {
    const zero = { text: '0', fresh: true };
    assert.equal(stepEntry('weight', zero, '', -1, 'kg').text, '0');
    assert.equal(stepEntry('weight', zero, '', -1, 'kg', true).text, '-2.5');
  });
});
