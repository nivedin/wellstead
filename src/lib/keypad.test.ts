/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { entryText, nextMultiple, pressKey, startEntry, type Entry, type FieldKind, type Key } from './keypad';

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

  it('steps to the next multiple, not by a whole step from an odd value', () => {
    assert.equal(nextMultiple(137.8, 5, 1), 140);
    assert.equal(nextMultiple(137.8, 5, -1), 135);
    assert.equal(nextMultiple(62.5, 2.5, 1), 65);
    assert.equal(nextMultiple(62.5, 2.5, -1), 60);
    assert.equal(nextMultiple(-1, 2.5, -1), -2.5);
  });
});
