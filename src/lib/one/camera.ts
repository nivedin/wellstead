/**
 * The cameras One at a Time's pictures were rendered with, so what the app draws itself (the number, the plates, the
 * glow, the clock) stands in the same room. Points are metres: x along the bar, y towards the feet, z up. Places on
 * the stage are points of a 390 × 844 screen, which the app scales to its own.
 */
export const STAGE = { width: 390, height: 844 };

export type Vec = readonly [number, number, number];
/** A place on the stage, and how many of its points a metre is there. */
export type Spot = { x: number; y: number; k: number };

export type Camera = {
  eye: Vec;
  forward: Vec;
  right: Vec;
  up: Vec;
  /** Points a metre takes one metre away. */
  focal: number;
  /** Where the middle of the picture lands. */
  x: number;
  y: number;
};

const RAD = Math.PI / 180;
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};

/** `fov` is from top to bottom, in degrees; `shift` moves the picture by shares of the stage's width and height. */
export function camera({ eye, look, fov, shift }: { eye: Vec; look: Vec; fov: number; shift: readonly [number, number] }): Camera {
  const forward = unit(minus(look, eye));
  const right = unit(cross(forward, [0, 0, 1]));
  return {
    eye,
    forward,
    right,
    up: cross(right, forward),
    focal: STAGE.height / 2 / Math.tan((fov * RAD) / 2),
    x: STAGE.width / 2 + shift[0] * STAGE.width,
    y: STAGE.height / 2 - shift[1] * STAGE.height,
  };
}

/** Where a point of the room is on the stage. */
export function spot(c: Camera, x: number, y: number, z: number): Spot {
  'worklet';
  const dx = x - c.eye[0];
  const dy = y - c.eye[1];
  const dz = z - c.eye[2];
  const k = c.focal / (dx * c.forward[0] + dy * c.forward[1] + dz * c.forward[2]);
  return {
    x: c.x + k * (dx * c.right[0] + dy * c.right[1] + dz * c.right[2]),
    y: c.y - k * (dx * c.up[0] + dy * c.up[1] + dz * c.up[2]),
    k,
  };
}

/** The middle of the bar in the lifter's hands, and hung over the rest. */
export const HELD: Vec = [0, 0.45, 1.1];
export const HUNG: Vec = [0.45, 0.32, 1.14];

/** Beside the bar, for a lift. */
export const BESIDE = camera({ eye: [2.3, 1.62, 1.42], look: [0.16, 0.42, 0.84], fov: 50, shift: [0, -0.06] });

/** In front of the bench, for the rest: 2.45 m from the bar, 276 points to its metre, at height 326 on the stage. */
export const RESTING = (() => {
  const away = 2.45;
  const metre = 276;
  const [rise, turn] = [9 * RAD, -34 * RAD];
  const from: Vec = [Math.sin(turn) * Math.cos(rise), -Math.cos(turn) * Math.cos(rise), Math.sin(rise)];
  return camera({
    eye: [HUNG[0] + from[0] * away, HUNG[1] + from[1] * away, HUNG[2] + from[2] * away],
    look: HUNG,
    fov: (2 * Math.atan(STAGE.height / 2 / (metre * away))) / RAD,
    shift: [0, (STAGE.height / 2 - 326) / STAGE.height],
  });
})();

/** The edge of a disc on the held bar: `at` along it, `r` round it. */
export function ring(at: number, r: number): Spot[] {
  'worklet';
  const edge: Spot[] = [];
  for (let i = 0; i < 28; i++) {
    const turn = (i / 28) * Math.PI * 2;
    edge.push(spot(BESIDE, at, HELD[1] + r * Math.cos(turn), HELD[2] + r * Math.sin(turn)));
  }
  return edge;
}

/** The outline round some places, in order. */
export function hull(spots: Spot[]): Spot[] {
  'worklet';
  const sorted = [...spots].sort((a, b) => a.x - b.x || a.y - b.y);
  const outline: Spot[] = [];
  // Along the bottom from left to right, then back along the top, leaving out what would turn it inwards.
  for (const way of [sorted, sorted.slice(0, -1).reverse()]) {
    const start = outline.length === 0 ? 0 : outline.length - 1;
    for (const p of way) {
      while (outline.length - start > 1) {
        const [o, q] = [outline[outline.length - 2], outline[outline.length - 1]];
        if ((q.x - o.x) * (p.y - o.y) - (q.y - o.y) * (p.x - o.x) > 0) break;
        outline.pop();
      }
      outline.push(p);
    }
  }
  return outline.slice(0, -1);
}

/** The 3 × 3 matrix, row by row, that carries a `width` × `height` sheet onto four places, clockwise from its top left. */
export function warp(width: number, height: number, [a, b, c, d]: readonly [Spot, Spot, Spot, Spot]): number[] {
  const sx = a.x - b.x + c.x - d.x;
  const sy = a.y - b.y + c.y - d.y;
  const [dx1, dx2, dy1, dy2] = [b.x - c.x, d.x - c.x, b.y - c.y, d.y - c.y];
  const q = dx1 * dy2 - dx2 * dy1;
  const m = (sx * dy2 - dx2 * sy) / q;
  const n = (dx1 * sy - sx * dy1) / q;
  return [
    (b.x - a.x + m * b.x) / width,
    (d.x - a.x + n * d.x) / height,
    a.x,
    (b.y - a.y + m * b.y) / width,
    (d.y - a.y + n * d.y) / height,
    a.y,
    m / width,
    n / height,
    1,
  ];
}
