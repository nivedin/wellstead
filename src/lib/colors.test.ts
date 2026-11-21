import assert from 'node:assert/strict';
import { before, describe, it, mock } from 'node:test';

import { contrast, difference, dimmed, over } from './colors';

// The theme's iOS colours come from the system; these tests read its plain values only.
mock.module('expo-router', { exports: { Color: {} } });
mock.module('react-native', { exports: { useColorScheme: () => 'light' } });

let theme: typeof import('../constants/theme');
before(async () => {
  theme = await import('../constants/theme');
});

describe('colors', () => {
  it('dims each channel', () => {
    assert.equal(dimmed('#804020', 0.5), '#402010');
  });

  it('lays one colour over another', () => {
    assert.equal(over('#FFFFFF', '#000000', 0.5), '#808080');
  });

  it('measures how different two colours look', () => {
    assert.equal(difference('#777777', '#777777'), 0);
    assert.ok(Math.abs(difference('#000000', '#FFFFFF') - 100) < 0.01);
  });

  it('measures contrast as WCAG does', () => {
    assert.equal(contrast('#000000', '#FFFFFF'), 21);
    assert.equal(contrast('#777777', '#777777'), 1);
  });
});

describe('heart-rate red as text', () => {
  for (const scheme of ['light', 'dark'] as const) {
    it(`reads on every surface it's on, ${scheme}`, () => {
      const { heart, heartText } = theme.heartColors[scheme];
      const { surface, background } = theme.hex[scheme];
      // The card's corner, where its red glow is strongest.
      const corner = over(surface, heart, scheme === 'light' ? 0.09 : 0.2);
      for (const behind of [surface, background, corner]) {
        assert.ok(contrast(heartText, behind) >= 4.5, `${heartText} on ${behind}: ${contrast(heartText, behind)}`);
      }
    });
  }

  it('is the same whatever the accent, and never looks like one', async () => {
    const { accents } = await import('../constants/accents');
    for (const scheme of ['light', 'dark'] as const) {
      for (const [token, red] of Object.entries(theme.heartColors[scheme])) {
        for (const [name, accent] of Object.entries(accents)) {
          // Ember is the nearest: its orange beside the heart's red, as Time sits beside Heart.
          const apart = difference(red, accent[scheme]);
          assert.ok(apart >= 15, `${scheme} ${token} ${red} and ${name} ${accent[scheme]}: ${apart.toFixed(1)}`);
        }
      }
    }
  });
});
