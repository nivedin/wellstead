/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { pastedLines, pastedNames } from './paste-text';

const text = 'PPL — 3 days\n\nPush\nBench Press 4x6-8\n- Cable Y-Raise: 3x15\n\nPull\nDeadlift 3x5 @ 80%';

describe('a pasted program', () => {
  it('shows its first line as the title and lines without numbers as headings', () => {
    assert.deepEqual(
      pastedLines(text).map((l) => l.style),
      ['title', 'blank', 'heading', 'line', 'line', 'blank', 'heading', 'line'],
    );
  });

  it('names its exercises without their numbers', () => {
    assert.deepEqual(pastedNames(text), ['Bench Press', 'Cable Y-Raise', 'Deadlift']);
  });
});
