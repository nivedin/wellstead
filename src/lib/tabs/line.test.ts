/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  blurAt,
  dragged,
  nameSeen,
  namesAt,
  placeAt,
  poseOf,
  posesOf,
  released,
  seenAt,
  startsOf,
  wallAt,
  wallGrows,
  whoAt,
} from './line';

describe('placeAt', () => {
  it('has each place where the approved page has it', () => {
    // From the page's own maths.
    for (const [k, x, y, scale] of [[-1, -55.82, 314.81, 1.1933], [0, 131.94, 298.36, 0.9487], [1, 255.82, 287.5, 0.7873], [4, 460.03, 269.61, 0.5213]] as const) {
      const at = placeAt(k);
      for (const [mine, theirs, by] of [[at.x, x, 0.01], [at.y, y, 0.01], [at.scale, scale, 0.0001]])
        assert.ok(Math.abs(mine - theirs) < by, `${k}: ${mine} is not ${theirs}`);
    }
  });
});

describe('seenAt', () => {
  it('shows the one in front in full, less the further back, and lets the one passed go', () => {
    for (const dark of [true, false]) {
      assert.equal(seenAt(0, dark), 1);
      assert.ok(seenAt(3, dark) < seenAt(2, dark) && seenAt(12, dark) === 0);
      assert.ok(seenAt(-1, dark) <= 0.6 && seenAt(-2, dark) === 0);
    }
    assert.equal(blurAt(0), 0);
    assert.ok(blurAt(-0.5) > 1);
  });
});

describe('poses', () => {
  const chest = [{ muscle: 'chest' as const, sets: 6 }];
  const back = [{ muscle: 'back' as const, sets: 6 }];
  const quads = [{ muscle: 'quads' as const, sets: 6 }];
  it('turns to what works', () => {
    assert.equal(poseOf(chest), 'hips-front');
    assert.equal(poseOf(back), 'hips-back');
    assert.equal(poseOf(quads), 'stand-front');
    assert.equal(poseOf([{ muscle: 'glutes', sets: 6 }]), 'stand-back');
    assert.equal(poseOf([]), 'hips-front');
  });

  it('has no one stand like the one before', () => {
    assert.deepEqual(posesOf([chest, chest, chest, back, quads]), ['hips-front', 'stand-front', 'hips-front', 'hips-back', 'stand-front']);
  });
});

describe('the line under a finger', () => {
  it('follows it, and gives less past its ends', () => {
    assert.equal(dragged(1, -150, 4), 2);
    assert.ok(dragged(0, 100, 4) > -0.25 && dragged(0, 100, 4) < 0);
    assert.equal(dragged(0, 900, 4), -0.25);
    assert.ok(dragged(4, -150, 4) < 4.4);
  });

  it('goes on with a flick, two places at most, and stays in the line', () => {
    assert.equal(released(0.4, 0, 0, 4), 0);
    assert.equal(released(0.4, 0, -600, 4), 1);
    assert.equal(released(1.2, 0, -6000, 9), 2);
    assert.equal(released(-0.2, 0, 2000, 4), 0);
    assert.equal(released(0.3, 0, -3000, 0), 0);
  });
});

describe('the wall', () => {
  it('has three to a row, and grows past two rows', () => {
    assert.deepEqual(wallAt(4), { x: 195, y: 378, scale: 0.345 });
    assert.equal(wallGrows(6), 0);
    assert.equal(wallGrows(7), 182);
  });
});

describe('whoAt', () => {
  const boxes = Array.from({ length: 6 }, () => ({ x: 40, y: 20, width: 154, height: 386 }));
  it('finds the nearest of those under a finger', () => {
    assert.equal(whoAt(130, 300, 0, boxes, true), 0);
    assert.equal(whoAt(290, 300, 0, boxes, true), 1);
    // The second stands partly behind the first.
    assert.equal(whoAt(195, 300, 0, boxes, true), 0);
    assert.equal(whoAt(195, 60, 0, boxes, true), null);
    assert.equal(whoAt(130, 300, 0, [], true), null);
  });

  it('finds the one just passed at the side, and no one before them', () => {
    assert.equal(whoAt(10, 300, 3, boxes, true), 2);
    assert.equal(whoAt(130, 300, 3, boxes, false), 3);
  });
});

describe('the names', () => {
  const starts = startsOf([100, 200, 50]);
  it('start one after the other', () => assert.deepEqual(starts, [0, 120, 340]));

  it('are moved so the one in front is first, and between two of them in between', () => {
    assert.equal(namesAt(0, starts), -0);
    assert.equal(namesAt(1, starts), -120);
    assert.equal(namesAt(1.5, starts), -230);
    assert.equal(namesAt(2, starts), -340);
  });

  it('are pulled a little past either end, and need no one there', () => {
    assert.equal(namesAt(-0.2, starts), 18);
    assert.equal(namesAt(2.2, starts).toFixed(3), '-358.000');
    assert.equal(namesAt(0, []), 0);
  });

  it('are clear in front and faint elsewhere', () => {
    assert.equal(nameSeen(1, 1), 1);
    assert.equal(nameSeen(2, 1), 0.26);
  });
});
