import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { grouped, groupingOf } from './grouped';

describe('grouped', () => {
  it('breaks up a number as the language does', () => {
    for (const locale of ['en-GB', 'en-IN', 'de-DE', 'fr-FR', 'es-ES', 'de-CH', 'pt-PT']) {
      const how = groupingOf(locale);
      for (const value of [0, 7, 250, 999, 1000, 8432, 12300, 123456, 1234567]) {
        // A point would be read by the stage as tenths, so there a narrow space takes its place.
        const read = value.toLocaleString(locale).replaceAll("'", '’').replaceAll('.', '\u202f');
        assert.equal(grouped(value, how), read, `${value} in ${locale}`);
      }
    }
  });

  it('says a value on its way as a whole one', () => {
    assert.equal(grouped(999.6, groupingOf('en-GB')), '1,000');
  });

  it('keeps to what the stage can write', () => {
    assert.equal(grouped(8432, groupingOf('ar-EG')), '8\u202f432');
  });
});
