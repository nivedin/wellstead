import assert from 'node:assert/strict';
import { it } from 'node:test';

import { initials } from './initials';

it('takes the letters a name’s first and last words start with', () => {
  assert.deepEqual(['maya', 'Maya Rao', ' Ana  de la Cruz ', 'élodie', '💪 Sam', '  '].map(initials), ['M', 'MR', 'AC', 'É', '💪S', '']);
});
