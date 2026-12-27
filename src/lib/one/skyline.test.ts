/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { clearance, skylineOf } from './skyline';

const still = { by: 1, x: 195, y: 287 };
const COLUMNS = 94;
const open = Array.from({ length: COLUMNS }, () => 340);
/** Nothing but a block from `left` to `right` on the stage, its top at `y`. */
const block = (left: number, right: number, y: number) => open.map((_, i) => (i * 5 - 40 >= left && i * 5 - 40 < right ? y : 340));
const number = { left: 40, right: 320, point: { left: 240, right: 254 } };

describe('skylineOf', () => {
  // One pixel to a point, 470 across: the rows from 100 to 400 in front of the number, and those from 200 to 400 behind it.
  const [width, near, far] = [470, { top: 100, foot: 400 }, { top: 200, foot: 400 }];
  const pixels = new Uint8Array(width * 500 * 4);
  const fill = (row: number, rows: number, left: number, right: number, colour: number[]) => {
    for (let y = row; y < row + rows; y++) for (let x = left; x < right; x++) pixels.set(colour, (y * width + x) * 4);
  };
  // In front, a shadow all over, a grey block from 260 down, a black one from 270 and a burgundy one from 240; behind, a
  // black one from 250.
  fill(0, 300, 0, 470, [0, 0, 0, 40]);
  fill(160, 140, 100, 150, [180, 180, 190, 255]);
  fill(170, 130, 200, 250, [30, 30, 36, 255]);
  fill(140, 160, 400, 430, [200, 34, 58, 255]);
  fill(300 + 50, 150, 300, 350, [30, 30, 36, 255]);
  const read = (dark: boolean) => skylineOf({ pixels, width, near, far, sharp: 1 }, 286, dark);

  it('finds the top of what is in front of the number', () => {
    const tops = read(false).near;
    assert.equal(tops.length, COLUMNS);
    assert.deepEqual([tops[10], tops[24], tops[44], tops[64], tops[82]], [340, 260, 270, 340, 240]);
  });

  it('finds the top of what is black where the number stands, in front of it or behind it', () => {
    const tops = read(false).black;
    assert.deepEqual([tops[10], tops[24], tops[44], tops[64], tops[82]], [340, 340, 270, 250, 340]);
    assert.ok(read(true).black.every((y) => y === 340));
  });
});

describe('clearance', () => {
  it('leaves the picture where it is under a number that can be read', () => {
    // Beside the point, or well under it.
    assert.equal(clearance({ near: block(100, 160, 240), black: open }, number, 286, still), 0);
    assert.equal(clearance({ near: block(200, 300, 320), black: open }, number, 286, still), 0);
    // Over a digit, or as black as one but beside the number.
    assert.equal(clearance({ near: block(60, 200, 240), black: block(340, 380, 240) }, number, 286, still), 0);
    assert.equal(clearance({ near: block(200, 300, 260), black: open }, { ...number, point: null }, 286, still), 0);
  });

  it('moves it down till the point stands clear, and no further than it may go', () => {
    assert.equal(clearance({ near: block(200, 300, 260), black: open }, number, 286, still), 31);
    assert.equal(clearance({ near: block(200, 300, 120), black: open }, number, 286, still), 70);
  });

  it('moves it down till black no longer meets black', () => {
    assert.equal(clearance({ near: open, black: block(60, 120, 262) }, { ...number, point: null }, 286, still), 25);
  });

  it('sees the picture as it is enlarged', () => {
    const zoom = { by: 1.2, x: 500, y: 287 };
    // The block at 280 to 320 is at 236 to 284 once enlarged.
    assert.equal(clearance({ near: block(280, 320, 262), black: open }, number, 286, still), 0);
    assert.equal(Math.round(clearance({ near: block(280, 320, 262), black: open }, number, 286, zoom)), 34);
  });
});
