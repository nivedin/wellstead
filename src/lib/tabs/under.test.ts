/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { SHEET, standing, underOf, workGlow, onBar, type Under } from './under';

const close = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`);

/** Where the approved pages stand a name on each bar: a CSS `matrix3d`'s 3 × 3, by rows. */
const approved: Partial<Record<Under | 'rest', number[]>> = {
  front: [0.21164383, -0.012704554, 25.26764, -0.057628448, 0.24136581, 107.13518, -0.00011777536, -6.7219862e-5, 1],
  legs: [0.16422929, -0.0086987913, 59.827089, -0.042038732, 0.19971702, 108.7857, -0.00012125958, -4.554341e-5, 1],
  whole: [0.16349222, -0.011201458, 60.610692, -0.045654052, 0.19406263, 106.042, -0.00011925768, -5.8646375e-5, 1],
  rest: [0.33700291, 0.01538269, -2.8848937, 0.038685697, 0.35619673, 93.937983, 0.00027851385, 7.8885587e-5, 1],
};
/** How much further up those pages draw a picture from further back than they were taken. */
const lifted: Partial<Record<Under | 'rest', number>> = { legs: 16, whole: 16 };

const at = (m: number[], x: number, y: number) => {
  const w = m[6] * x + m[7] * y + m[8];
  return { x: (m[0] * x + m[1] * y + m[2]) / w, y: (m[3] * x + m[4] * y + m[5]) / w };
};

describe('standing', () => {
  it('stands a name on the bar where the approved pages do', () => {
    for (const [view, matrix] of Object.entries(approved) as [Under, number[]][]) {
      const own = standing(view);
      for (const [x, y] of [[0, 0], [SHEET.width, 0], [SHEET.width, SHEET.height], [0, SHEET.height], [700, 300]]) {
        const [mine, theirs] = [at(own, x, y), at(matrix, x, y)];
        close(mine.x, theirs.x, 1.2, `${view} ${x},${y} across`);
        close(mine.y, theirs.y - (lifted[view] ?? 0), 1.2, `${view} ${x},${y} down`);
      }
    }
  });

  it('has the foot of the sheet on the bar', () => {
    for (const view of ['front', 'back', 'legs', 'whole', 'wholeback', 'rest'] as const) {
      const foot = at(standing(view), SHEET.width / 2, SHEET.height);
      const bar = onBar(view, 0);
      close(foot.x, bar.x, 0.01, view);
      close(foot.y, bar.y, 0.01, view);
    }
  });
});

describe('underOf', () => {
  it('turns to what the workout trains', () => {
    assert.equal(underOf([{ muscle: 'chest', sets: 6 }, { muscle: 'triceps', sets: 5 }]), 'front');
    assert.equal(underOf([{ muscle: 'back', sets: 8 }, { muscle: 'biceps', sets: 4 }]), 'back');
    assert.equal(underOf([{ muscle: 'quads', sets: 9 }, { muscle: 'glutes', sets: 4 }]), 'legs');
    assert.equal(underOf([{ muscle: 'hamstrings', sets: 9 }, { muscle: 'glutes', sets: 6 }, { muscle: 'quads', sets: 3 }]), 'wholeback');
    assert.equal(underOf([{ muscle: 'quads', sets: 6 }, { muscle: 'chest', sets: 6 }, { muscle: 'back', sets: 4 }]), 'whole');
    assert.equal(underOf([{ muscle: 'back', sets: 6 }, { muscle: 'hamstrings', sets: 5 }, { muscle: 'chest', sets: 2 }]), 'wholeback');
  });

  it('is the front with nothing worked', () => assert.equal(underOf([]), 'front'));
});

describe('workGlow', () => {
  it('lights all of the body for whole-body work, and none of it for none', () => {
    assert.ok(workGlow([], [{ muscle: 'full_body' }]).every((v) => v === 0.6));
    assert.ok(workGlow([], [{ muscle: 'cardio' }]).every((v) => v === 0));
    assert.ok(workGlow([{ muscle: 'chest', sets: 3 }], [{ muscle: 'full_body' }]).some((v) => v === 0));
  });

  it('lights every muscle with most of the sets fully, and a helper less', () => {
    const [chest, back, shoulders, , triceps] = workGlow(
      [{ muscle: 'shoulders', sets: 10 }, { muscle: 'chest', sets: 6 }, { muscle: 'triceps', sets: 2 }],
      [],
    );
    assert.equal(shoulders, 1);
    assert.equal(chest, 1);
    assert.equal(back, 0);
    assert.ok(triceps > 0.3 && triceps < 0.5, `${triceps}`);
  });
});
