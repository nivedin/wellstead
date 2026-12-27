// Makes assets/body/turntable.bin, the body Profile draws on its turntable: standing as in the pictures, without what's
// never seen as it turns, and with how each lamp falls on every point of it as it does. About two minutes.
//
//   npx tsx scripts/one/turntable.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';

import { BONE_COUNT, createPoser } from '../../src/lib/motion/solver';
import {
  DAY,
  DISC,
  FOURS,
  FRONT,
  LIT,
  NUMBERS,
  PART,
  PROFILE,
  RIMS,
  SKY,
  STAGE,
  TICKS,
  TOP,
  WATT,
  WAVES,
  writeTurntable,
  type Lamp,
  type Lit,
} from '../../src/lib/tabs/turntable';

const file = (path: string) => new URL(`../../${path}`, import.meta.url);

// ---- The body, standing

const bytes = readFileSync(file('assets/body/body.bin'));
const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
const head = new DataView(data);
const [count, corners, scale] = [head.getUint32(0, true), head.getUint32(4, true), head.getFloat32(8, true)];
const centre = [12, 16, 20].map((at) => head.getFloat32(at, true));
const from = {
  position: new Int16Array(data, 24, count * 4),
  normal: new Int8Array(data, 24 + count * 8, count * 4),
  baked: new Uint8Array(data, 24 + count * 12, count * 4),
  index: new Uint16Array(data, 24 + count * 16, corners),
};
const skin = 24 + count * 16 + Math.ceil((corners * 2) / 4) * 4;
const bone = new Uint8Array(data, skin, count * 4);
const weight = new Uint8Array(data, skin + count * 4, count * 4);

const { poses } = JSON.parse(readFileSync(file('scripts/one/poses.json'), 'utf8')) as { poses: Record<string, { basis: number[][] }> };
const poser = createPoser();
/** The model's space, Y up, to this one. */
const upright = new Matrix4().set(1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1);
const posed: Matrix4[] = [];
for (let i = 0; i < BONE_COUNT; i++) {
  const parent = poser.parent[i];
  const on = parent < 0 ? poser.rest[i].clone() : posed[parent].clone().multiply(poser.offset[i]);
  posed.push(on.multiply(new Matrix4().fromArray(poses.st1.basis[i])));
}
const moves = posed.map((to, i) => to.clone().multiply(poser.restInverse[i]).multiply(upright));

const place = new Float32Array(count * 3);
const facing = new Float32Array(count * 3);
const point = new Vector3();
const spare = new Vector3();
for (let v = 0; v < count; v++) {
  const at = [0, 1, 2].map((a) => (from.position[v * 4 + a] / 32767) * scale + centre[a]);
  const way = [0, 1, 2].map((a) => from.normal[v * 4 + a] / 127);
  const [to, turned] = [new Vector3(), new Vector3()];
  for (let k = 0; k < 4; k++) {
    const share = weight[v * 4 + k] / 255;
    if (share === 0) continue;
    const move = moves[bone[v * 4 + k]];
    to.addScaledVector(point.set(at[0], at[1], at[2]).applyMatrix4(move), share);
    turned.addScaledVector(spare.set(way[0], way[1], way[2]).transformDirection(move), share);
  }
  turned.normalize();
  to.toArray(place, v * 3);
  turned.toArray(facing, v * 3);
}
/** The feet's own skin, whole, and none of the cords that run over it. */
const high0 = (v: number) => (from.position[v * 4 + 1] / 32767) * scale + centre[1];
const up0 = Int32Array.from({ length: count }, (_, v) => v);
const root = (v: number) => {
  while (up0[v] !== v) v = up0[v] = up0[up0[v]];
  return v;
};
for (let i = 0; i < corners; i += 3) for (const k of [1, 2]) up0[root(from.index[i + k])] = root(from.index[i]);
const pieces = new Map<number, { points: number; low: number }>();
for (let v = 0; v < count; v++) {
  const piece = pieces.get(root(v)) ?? { points: 0, low: -1 };
  pieces.set(root(v), { points: piece.points + 1, low: Math.max(piece.low, high0(v)) });
}
const isFoot = (v: number) => {
  const { points, low } = pieces.get(root(v))!;
  return low < -0.83 && points > 800;
};
const isCord = (v: number) => high0(v) < -0.846 && !isFoot(v);
const isCore = (v: number) => from.baked[v * 4 + 3] < 200 && !isFoot(v);

// ---- The disc, and its ticks

type Corner = { at: number[]; way: number[]; part: number };
const added: Corner[] = [];
const addedIndex: number[] = [];
const put = (corner: Corner) => count + added.push(corner) - 1;
/** Its outline from the middle out and down its side: how far out, how high, and the way it faces there (out, up). */
const outline: [number, number, number, number][] = [
  ...[0.02, 0.06, 0.1, 0.14, 0.18, 0.22, 0.26, 0.3, 0.34, 0.38, DISC - 0.0325].map((r): [number, number, number, number] => [r, 0, 0, 1]),
  [DISC - 0.0325, 0, -0.7, 0.7], [DISC - 0.0315, -0.0015, -0.7, 0.7], [DISC - 0.0315, -0.0015, 0, 1], [DISC - 0.0355, -0.0015, 0, 1],
  [DISC - 0.03, 0, 0, 1], [DISC - 0.006, 0, 0, 1], [DISC - 0.006, 0, 0.1, 0.99], [DISC - 0.0015, -0.0015, 0.7, 0.7], [DISC, -0.006, 1, 0], [DISC, -0.05, 1, 0],
];
const ROUND = 120;
const middle = put({ at: [0, 0, 0], way: [0, 0, 1], part: PART.disc });
let before: number[] = [];
for (const [r, z, out, up] of outline) {
  const ring = Array.from({ length: ROUND + 1 }, (_, i) => {
    const a = (i / ROUND) * Math.PI * 2;
    return put({ at: [Math.cos(a) * r, Math.sin(a) * r, z], way: [Math.cos(a) * out, Math.sin(a) * out, up], part: PART.disc });
  });
  for (let i = 0; i < ROUND; i++) {
    if (before.length === 0) addedIndex.push(middle, ring[i], ring[i + 1]);
    else addedIndex.push(before[i], ring[i], ring[i + 1], before[i], ring[i + 1], before[i + 1]);
  }
  before = ring;
}
for (let i = 0; i < TICKS; i++) {
  const a = (i / TICKS) * Math.PI * 2;
  const [long, wide] = i % 6 === 0 ? [0.026, 0.006] : [0.014, 0.0035];
  const r = DISC - 0.045 - long / 2;
  const corner = (x: number, y: number) =>
    put({
      at: [Math.cos(a) * (r + (x * long) / 2) - Math.sin(a) * ((y * wide) / 2), Math.sin(a) * (r + (x * long) / 2) + Math.cos(a) * ((y * wide) / 2), 0.0012],
      way: [0, 0, 1],
      part: PART.tick,
    });
  const [p, q, s, t] = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  addedIndex.push(p, q, s, p, s, t);
}

const all = count + added.length;
const at = new Float32Array(all * 3);
const way = new Float32Array(all * 3);
const part = new Uint8Array(all);
at.set(place);
way.set(facing);
for (let v = 0; v < count; v++) part[v] = isCore(v) ? PART.core : from.normal[v * 4 + 3];
added.forEach((corner, i) => {
  at.set(corner.at, (count + i) * 3);
  way.set(corner.way, (count + i) * 3);
  part[count + i] = corner.part;
});
const bare: number[] = [];
for (let i = 0; i < corners; i += 3) {
  const three = [from.index[i], from.index[i + 1], from.index[i + 2]];
  if (!three.every(isCord)) bare.push(...three);
}
const index = Uint32Array.from([...bare, ...addedIndex]);
const triangles = index.length / 3;

// ---- What's in the way of light: every triangle, in a tree of boxes

const LEAF = 4;
const order = Uint32Array.from({ length: triangles }, (_, i) => i);
const low = new Float32Array(triangles * 3);
const high = new Float32Array(triangles * 3);
for (let t = 0; t < triangles; t++)
  for (let a = 0; a < 3; a++) {
    const three = [0, 1, 2].map((k) => at[index[t * 3 + k] * 3 + a]);
    low[t * 3 + a] = Math.min(...three);
    high[t * 3 + a] = Math.max(...three);
  }
const boxes: number[] = []; // six for each: its lowest and highest corner
const nodes: number[] = []; // two for each: where its triangles start and how many, or its second child and 0
function build(start: number, end: number): number {
  const node = nodes.length / 2;
  nodes.push(0, 0);
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = start; i < end; i++)
    for (let a = 0; a < 3; a++) {
      box[a] = Math.min(box[a], low[order[i] * 3 + a]);
      box[3 + a] = Math.max(box[3 + a], high[order[i] * 3 + a]);
    }
  boxes.push(...box);
  if (end - start <= LEAF) {
    nodes[node * 2] = start;
    nodes[node * 2 + 1] = end - start;
    return node;
  }
  const axis = [0, 1, 2].reduce((most, a) => (box[3 + a] - box[a] > box[3 + most] - box[most] ? a : most), 0);
  order.subarray(start, end).sort((a, b) => low[a * 3 + axis] + high[a * 3 + axis] - low[b * 3 + axis] - high[b * 3 + axis]);
  const half = (start + end) >> 1;
  build(start, half);
  nodes[node * 2] = build(half, end);
  return node;
}
build(0, triangles);
const boxOf = Float32Array.from(boxes);
const nodeOf = Uint32Array.from(nodes);
// Each triangle as a corner and two sides, in the tree's order.
const shape = new Float32Array(triangles * 9);
order.forEach((t, i) => {
  const [p, q, s] = [0, 1, 2].map((k) => index[t * 3 + k] * 3);
  for (let a = 0; a < 3; a++) {
    shape[i * 9 + a] = at[p + a];
    shape[i * 9 + 3 + a] = at[q + a] - at[p + a];
    shape[i * 9 + 6 + a] = at[s + a] - at[p + a];
  }
});
const stack = new Uint32Array(96);
/** Whether anything is between a point and what's `far` along a way from it. */
function blocked(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number): boolean {
  const [ix, iy, iz] = [1 / dx, 1 / dy, 1 / dz];
  let top = 0;
  stack[top++] = 0;
  while (top > 0) {
    const node = stack[--top];
    const b = node * 6;
    const x0 = (boxOf[b] - ox) * ix, x1 = (boxOf[b + 3] - ox) * ix;
    const y0 = (boxOf[b + 1] - oy) * iy, y1 = (boxOf[b + 4] - oy) * iy;
    const z0 = (boxOf[b + 2] - oz) * iz, z1 = (boxOf[b + 5] - oz) * iz;
    const near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0);
    const end = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), far);
    if (near > end) continue;
    const [start, many] = [nodeOf[node * 2], nodeOf[node * 2 + 1]];
    if (many === 0) {
      stack[top++] = start;
      stack[top++] = node + 1;
      continue;
    }
    for (let i = start * 9; i < (start + many) * 9; i += 9) {
      const ax = shape[i + 3], ay = shape[i + 4], az = shape[i + 5], bx = shape[i + 6], by = shape[i + 7], bz = shape[i + 8];
      const px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx;
      const det = ax * px + ay * py + az * pz;
      if (Math.abs(det) < 1e-12) continue;
      const sx = ox - shape[i], sy = oy - shape[i + 1], sz = oz - shape[i + 2];
      const u = (sx * px + sy * py + sz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax;
      const w = (dx * qx + dy * qy + dz * qz) / det;
      if (w < 0 || u + w > 1) continue;
      const t = (bx * qx + by * qy + bz * qz) / det;
      if (t > 0 && t < far) return true;
    }
  }
  return false;
}

// ---- What's seen as it turns

const VIEWS = 90;
const FINE = 3;
const [wide, tall] = [STAGE.width * FINE, STAGE.height * FINE];
const eye = new Vector3(...PROFILE.eye);
const ahead = new Vector3(...PROFILE.look).sub(eye);
const focal = PROFILE.metre * ahead.length() * FINE;
ahead.normalize();
const right = new Vector3().crossVectors(ahead, new Vector3(0, 0, 1)).normalize();
const up = new Vector3().crossVectors(right, ahead);
const seen = new Uint8Array(triangles);
/** How much more of the time each point is seen from the side its normal's on than from behind. */
const sided = new Float32Array(all);
{
  const depth = new Float32Array(wide * tall);
  const whose = new Int32Array(wide * tall);
  const [sx, sy, sz] = [new Float32Array(all), new Float32Array(all), new Float32Array(all)];
  for (let view = 0; view < VIEWS; view++) {
    const turn = (view / VIEWS) * Math.PI * 2;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    for (let v = 0; v < all; v++) {
      const [x, y, z] = [at[v * 3], at[v * 3 + 1], at[v * 3 + 2]];
      point.set(x * c - y * s, x * s + y * c, z).sub(eye);
      const deep = point.dot(ahead);
      sx[v] = wide / 2 + (focal * point.dot(right)) / deep;
      sy[v] = tall / 2 - (focal * point.dot(up)) / deep;
      sz[v] = deep;
    }
    depth.fill(Infinity);
    whose.fill(-1);
    for (let t = 0; t < triangles; t++) {
      const [a, b, d] = [index[t * 3], index[t * 3 + 1], index[t * 3 + 2]];
      const area = (sx[b] - sx[a]) * (sy[d] - sy[a]) - (sy[b] - sy[a]) * (sx[d] - sx[a]);
      if (Math.abs(area) < 1e-9) continue;
      const back = part[a] === PART.core ? 0.022 : 0;
      const [x0, x1] = [Math.max(0, Math.floor(Math.min(sx[a], sx[b], sx[d]))), Math.min(wide - 1, Math.ceil(Math.max(sx[a], sx[b], sx[d])))];
      const [y0, y1] = [Math.max(0, Math.floor(Math.min(sy[a], sy[b], sy[d]))), Math.min(tall - 1, Math.ceil(Math.max(sy[a], sy[b], sy[d])))];
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const u = ((sx[b] - x) * (sy[d] - y) - (sy[b] - y) * (sx[d] - x)) / area;
          const w = ((sx[d] - x) * (sy[a] - y) - (sy[d] - y) * (sx[a] - x)) / area;
          if (u < -0.02 || w < -0.02 || u + w > 1.02) continue;
          const z = sz[a] * u + sz[b] * w + sz[d] * (1 - u - w) + back;
          if (z < depth[y * wide + x]) {
            depth[y * wide + x] = z;
            whose[y * wide + x] = t;
          }
        }
    }
    for (const t of whose) {
      if (t < 0) continue;
      seen[t] = 1;
      for (let k = 0; k < 3; k++) {
        const v = index[t * 3 + k];
        const [x, y, z] = [at[v * 3], at[v * 3 + 1], at[v * 3 + 2]];
        const [nx, ny, nz] = [way[v * 3], way[v * 3 + 1], way[v * 3 + 2]];
        sided[v] += (nx * c - ny * s) * (eye.x - (x * c - y * s)) + (nx * s + ny * c) * (eye.y - (x * s + y * c)) + nz * (eye.z - z);
      }
    }
  }
}
// Some of the model is inside out.
let turnedOver = 0;
for (let v = 0; v < count; v++)
  if (sided[v] < 0) {
    turnedOver++;
    for (let a = 0; a < 3; a++) way[v * 3 + a] *= -1;
  }
console.log(`${turnedOver} points faced the wrong way`);
// And what touches it, for the turns between those.
const touched = new Uint8Array(all);
for (let t = 0; t < triangles; t++) if (seen[t]) for (let k = 0; k < 3; k++) touched[index[t * 3 + k]] = 1;
const kept: number[] = [];
const renamed = new Int32Array(all).fill(-1);
const points: number[] = [];
for (let t = 0; t < triangles; t++) {
  const three = [index[t * 3], index[t * 3 + 1], index[t * 3 + 2]];
  if (!seen[t] && !three.every((v) => touched[v])) continue;
  for (const v of three) {
    if (renamed[v] < 0) renamed[v] = points.push(v) - 1;
    kept.push(renamed[v]);
  }
}
console.log(`${points.length} of ${all} points, ${kept.length / 3} of ${triangles} triangles are seen`);

// ---- The light on it

/** Points spread evenly over a square, `run`s of them each in its own way. */
const spread = (n: number, run: number): [number, number] => [(0.5 + n * 0.7548776662 + run * 0.37) % 1, (0.5 + n * 0.569840291 + run * 0.61) % 1];
const TURNS = 48;
/** How many points of a lamp are looked at from each point of the body, at each turn. */
const RAYS = 10;
type Shine = { x: number; y: number; z: number; ax: number; ay: number; az: number; tan: number; sharp: number; power: number };
/** So many points of a lamp, as the body sees it once it has turned. */
function shines(lamp: Lamp, turn: number, run: number, rays: number): Shine[] {
  const own = new Vector3(...lamp.at);
  const aim = new Vector3(...lamp.aim).sub(own).normalize();
  const side = new Vector3().crossVectors(aim, Math.abs(aim.z) > 0.95 ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1)).normalize();
  const over = new Vector3().crossVectors(side, aim);
  const back = new Matrix4().makeRotationZ(-turn);
  const half = (lamp.spread * Math.PI) / 360;
  return Array.from({ length: rays }, (_, n) => {
    const [x, y] = spread(n + run * 7, run);
    const p = own.clone().addScaledVector(side, (x - 0.5) * lamp.size[0]).addScaledVector(over, (y - 0.5) * lamp.size[1]).applyMatrix4(back);
    const a = aim.clone().transformDirection(back);
    return { x: p.x, y: p.y, z: p.z, ax: a.x, ay: a.y, az: a.z, tan: Math.tan(half), sharp: 1 / (Math.tan(half) - half), power: (lamp.power * WATT) / rays };
  });
}
const lampsOf: Record<Lit, Lamp[]> = { top: [TOP], front: [FRONT], rim: [RIMS[1]], day: DAY };
const shone = Object.fromEntries(
  LIT.map((light) => [light, Array.from({ length: TURNS }, (_, t) => lampsOf[light].flatMap((lamp, i) => shines(lamp, (t / TURNS) * Math.PI * 2, t + i * 5, light === 'day' ? 14 : RAYS)))]),
) as Record<Lit, Shine[][]>;
/** The day's even light comes from everywhere, the page under it too. */
const sky = Array.from({ length: 160 }, (_, n) => {
  const [height, round] = spread(n, 3);
  const z = height * 2 - 1;
  const [out, a] = [Math.sqrt(1 - z * z), round * Math.PI * 2];
  return [Math.cos(a) * out, Math.sin(a) * out, z];
});

const numbers = new Float32Array(points.length * NUMBERS);
const open = new Float32Array(points.length);
const began = Date.now();
points.forEach((v, p) => {
  const [nx, ny, nz] = [way[v * 3], way[v * 3 + 1], way[v * 3 + 2]];
  const lift = part[v] === PART.tick ? 0.001 : 0.003;
  const [ox, oy, oz] = [at[v * 3] + nx * lift, at[v * 3 + 1] + ny * lift, at[v * 3 + 2] + nz * lift];
  let above = 0;
  for (const [dx, dy, dz] of sky) {
    const nl = nx * dx + ny * dy + nz * dz;
    if (nl <= 0) continue;
    if (blocked(ox + dx * 0.002, oy + dy * 0.002, oz + dz * 0.002, dx, dy, dz, 6)) continue;
    above += nl;
  }
  const even = (above * 4 * Math.PI * SKY) / sky.length;
  open[p] = Math.min(1, even / (Math.PI * SKY));
  let to = p * NUMBERS;
  for (const light of LIT) {
    const waves = WAVES[light];
    for (let t = 0; t < TURNS; t++) {
      let fall = light === 'day' ? even : 0;
      for (const { x, y, z, ax, ay, az, tan, sharp, power } of shone[light][t]) {
        let [dx, dy, dz] = [x - ox, y - oy, z - oz];
        const far = Math.hypot(dx, dy, dz);
        dx /= far;
        dy /= far;
        dz /= far;
        const nl = nx * dx + ny * dy + nz * dz;
        const faces = -(dx * ax + dy * ay + dz * az);
        if (nl <= 0 || faces <= 0) continue;
        const reach = Math.max((tan - Math.sqrt(Math.max(1 - faces * faces, 0)) / faces) * sharp, 0);
        if (reach === 0 || blocked(ox + dx * 0.002, oy + dy * 0.002, oz + dz * 0.002, dx, dy, dz, far)) continue;
        fall += (power * reach * faces * nl) / (far * far);
      }
      const turn = (t / TURNS) * Math.PI * 2;
      numbers[to] += fall / TURNS;
      // Quick waves are damped, or light would ripple past a shadow's edge.
      for (let n = 1; n <= waves; n++) {
        const damp = Math.sin((Math.PI * n) / (waves + 1)) / ((Math.PI * n) / (waves + 1));
        numbers[to + n * 2 - 1] += (2 * damp * fall * Math.cos(n * turn)) / TURNS;
        numbers[to + n * 2] += (2 * damp * fall * Math.sin(n * turn)) / TURNS;
      }
    }
    to += 1 + 2 * waves;
  }
  if (p % 4000 === 0) console.log(`${p} points lit, ${Math.round((Date.now() - began) / 1000)} s`);
});

// ---- The file

const size = at.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
const position = new Int16Array(points.length * 4);
const normal = new Int8Array(points.length * 4);
points.forEach((v, p) => {
  for (let a = 0; a < 3; a++) {
    position[p * 4 + a] = Math.round((at[v * 3 + a] / size) * 32767);
    normal[p * 4 + a] = Math.round(way[v * 3 + a] * 127);
  }
  position[p * 4 + 3] = Math.round(open[p] * 32767);
  normal[p * 4 + 3] = part[v];
});
const most = new Float32Array(NUMBERS);
for (let i = 0; i < numbers.length; i++) most[i % NUMBERS] = Math.max(most[i % NUMBERS], Math.abs(numbers[i]));
const waves = Array.from({ length: FOURS }, (_, four) =>
  Int8Array.from({ length: points.length * 4 }, (_, i) => {
    const k = four * 4 + (i % 4);
    return k < NUMBERS ? Math.round((numbers[Math.floor(i / 4) * NUMBERS + k] / most[k]) * 127) : 0;
  }),
);
const out = writeTurntable({ points: points.length, scale: size, position, normal, waves, most, index: Uint16Array.from(kept) });
writeFileSync(file('assets/body/turntable.bin'), Buffer.from(out));
console.log(`assets/body/turntable.bin: ${(out.byteLength / 1e6).toFixed(2)} MB, ${Math.round((Date.now() - began) / 1000)} s`);
