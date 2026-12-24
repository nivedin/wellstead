// Bakes assets/body/body-lit.bin: the body standing still, as `lit-body.ts` draws it large. It's the
// mesh of body.bin mended for a close look, with the lamp's shadows worked out here once for each of
// the two ways it faces, so a phone only has to draw it.
//
//   node scripts/build-lit-body.mjs
//
// Laid out as body.bin is (see build-body-model.mjs), without the bones, and with these in place of
// its padding and shading:
//   int16[4]  position: the last is how lit the vertex is facing away, out of 32767
//   uint8[4]  baked shading; 255, or 0 for the core under the muscles; how lit it is facing you; opacity
import { readFileSync, writeFileSync } from 'node:fs';

/** As `views` and `KEY` in src/components/body/lit-body.ts, in degrees. */
const YAWS = [24, 205];
const KEY = { az: -62, el: 42 };

/** How far along the body a finger starts from its middle, and how far the core is sunk. */
const FINGER_EDGE = 0.3365;
const SINK = 0.004;

/** The shadow map's width, over `REACH` either side of the body's middle, and how soft its edge is. */
const SIZE = 3072;
const REACH = 1.05;
const SOFT = 0.03;
const TAPS = 48;

/**
 * The hands: past the wrist only the hand's own skin stays, whole. The feet likewise. The core under
 * the muscles is sunk a little, so it doesn't break through them, and told which muscle it lies under,
 * so a gap in a lit muscle is a deep groove of it and not a grey hole.
 */
function groom(data) {
  const view = new DataView(data), n = view.getUint32(0, true), m = view.getUint32(4, true), scale = view.getFloat32(8, true);
  const c = [12, 16, 20].map((a) => view.getFloat32(a, true));
  const pos = new Int16Array(data, 24, n * 4), nor = new Int8Array(data, 24 + n * 8, n * 4), col = new Uint8Array(data, 24 + n * 12, n * 4), idx = new Uint16Array(data, 24 + n * 16, m);
  const skinAt = 24 + n * 16 + Math.ceil((m * 2) / 4) * 4, bone = new Uint8Array(data, skinAt, n * 4), weight = new Uint8Array(data, skinAt + n * 4, n * 4);
  const at = (v, a) => (pos[v * 4 + a] / 32767) * scale + c[a];
  const core = new Uint8Array(n);
  let firstCore = n; while (firstCore > 0 && col[(firstCore - 1) * 4] === 140 && col[(firstCore - 1) * 4 + 3] === 255) firstCore--;
  for (let v = firstCore; v < n; v++) core[v] = 1;
  for (let v = 0; v < n; v++) { col[v * 4 + 1] = core[v] ? 0 : 255; }
  // The head's baked shading came in patches: one even tone, and the lights draw the face.
  for (let v = 0; v < firstCore; v++) if (nor[v * 4 + 3] === 0 && at(v, 1) > 0.67 && bone[v * 4] === 4) {
    col[v * 4] = 236;
    // Some of its faces were inside out.
    if (nor[v * 4] * at(v, 0) + nor[v * 4 + 1] * (at(v, 1) - 0.79) + nor[v * 4 + 2] * (at(v, 2) - 0.0) < 0) for (let a = 0; a < 3; a++) nor[v * 4 + a] = -nor[v * 4 + a];
  }
  // Pieces: vertices joined by triangles or lying on each other.
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const root = (v) => { while (up[v] !== v) v = up[v] = up[up[v]]; return v; };
  const join = (a, b) => { a = root(a); b = root(b); if (a !== b) up[a] = b; };
  for (let t = 0; t < m; t += 3) { join(idx[t], idx[t + 1]); join(idx[t], idx[t + 2]); }
  const same = new Map();
  for (let v = 0; v < firstCore; v++) { if (nor[v * 4 + 3] !== 0) continue; const k = pos[v * 4] + ',' + pos[v * 4 + 1] + ',' + pos[v * 4 + 2]; if (same.has(k)) join(v, same.get(k)); else same.set(k, v); }
  const past = (v) => at(v, 1) < 0.002 && Math.abs(at(v, 0)) > 0.2 && at(v, 1) > -0.2;
  const tally = new Map();
  for (let v = 0; v < firstCore; v++) if (past(v) && nor[v * 4 + 3] === 0) { const k = root(v) + (at(v, 0) < 0 ? 'R' : 'L'); tally.set(k, (tally.get(k) ?? 0) + 1); }
  const best = (side) => [...tally].filter(([k]) => k.endsWith(side)).sort((a, b) => b[1] - a[1])[0];
  const hands = new Set(['L', 'R'].map((side) => parseInt(best(side)[0])));
  const ease = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let v = 0; v < n; v++) {
    if (!past(v)) continue;
    if (core[v] || !hands.has(root(v))) { if (at(v, 1) < -0.016) col[v * 4 + 3] = 0; continue; }
    const x = Math.abs(at(v, 0)), y = at(v, 1), side = at(v, 0) >= 0 ? 0 : 10;
    if (y < -0.03) col[v * 4 + 3] = 255;
    // The palm goes with the hand, whole: shared with the forearm, it wrung out as the wrist turned.
    let kept = 0; for (let k = 0; k < 4; k++) { if (bone[v * 4 + k] === 7 + side) weight[v * 4 + k] = 0; kept += weight[v * 4 + k]; }
    if (kept === 0) { bone[v * 4] = 8 + side; weight[v * 4] = 255; } else for (let k = 0; k < 4; k++) weight[v * 4 + k] = Math.round((weight[v * 4 + k] / kept) * 255);
    if (y < -0.084 && (x < FINGER_EDGE || y < -0.102)) {
      const f = ease(-0.084, -0.106, y), t = ease(-0.122, -0.144, y);
      const w = [Math.round((1 - f) * 255), Math.round(f * (1 - t) * 255)]; w.push(255 - w[0] - w[1]);
      for (let k = 0; k < 3; k++) { bone[v * 4 + k] = 8 + side + k; weight[v * 4 + k] = w[k]; }
      weight[v * 4 + 3] = 0;
    }
  }
  // The feet: their own skin whole, toes and all, and nothing else through it.
  const foot = (v) => at(v, 1) < -0.82, count = new Map();
  for (let v = 0; v < firstCore; v++) if (foot(v) && nor[v * 4 + 3] === 0) { const k = root(v) + (at(v, 0) < 0 ? 'R' : 'L'); count.set(k, (count.get(k) ?? 0) + 1); }
  const feet = new Set(['L', 'R'].map((side) => parseInt([...count].filter(([k]) => k.endsWith(side)).sort((a, b) => b[1] - a[1])[0][0])));
  for (let v = 0; v < n; v++) if (foot(v)) { if (!core[v] && feet.has(root(v))) { if (at(v, 1) < -0.835) col[v * 4 + 3] = 255; } else if (at(v, 1) < -0.85) col[v * 4 + 3] = 0; }
  // The core.
  const cell = 0.03, grid = new Map(), key = (x, y, z) => Math.floor(x / cell) + ',' + Math.floor(y / cell) + ',' + Math.floor(z / cell);
  for (let v = 0; v < firstCore; v++) { const k = key(at(v, 0), at(v, 1), at(v, 2)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(v); }
  for (let v = firstCore; v < n; v++) {
    const p = [at(v, 0), at(v, 1), at(v, 2)]; let near = 1, id = 0;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (const o of grid.get(key(p[0] + i * cell, p[1] + j * cell, p[2] + k * cell)) ?? []) {
      const d = Math.hypot(at(o, 0) - p[0], at(o, 1) - p[1], at(o, 2) - p[2]); if (d < near) { near = d; id = nor[o * 4 + 3]; }
    }
    nor[v * 4 + 3] = near < 0.03 ? id : 0;
    for (let a = 0; a < 3; a++) pos[v * 4 + a] = Math.round(((p[a] - (nor[v * 4 + a] / 127) * SINK - c[a]) / scale) * 32767);
  }
  return data;
}

const file = (name) => new URL(`../assets/body/${name}`, import.meta.url);
const bytes = readFileSync(file('body.bin'));
const data = groom(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const view = new DataView(data);
const n = view.getUint32(0, true), m = view.getUint32(4, true), scale = view.getFloat32(8, true);
const centre = [12, 16, 20].map((at) => view.getFloat32(at, true));
const position = new Int16Array(data, 24, n * 4), normal = new Int8Array(data, 24 + n * 8, n * 4);
const colour = new Uint8Array(data, 24 + n * 12, n * 4), index = new Uint16Array(data, 24 + n * 16, m);
const point = (v) => [0, 1, 2].map((a) => (position[v * 4 + a] / 32767) * scale + centre[a]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** How much of the lamp reaches each vertex, 0 to 1, with the camera `yaw` degrees round. */
function lamp(yaw) {
  const rad = Math.PI / 180, y = yaw * rad, az = KEY.az * rad, el = KEY.el * rad;
  const right = [Math.cos(y), 0, -Math.sin(y)], back = [Math.sin(y), 0, Math.cos(y)];
  const to = unit([0, 1, 2].map((a) => (right[a] * Math.sin(az) + back[a] * Math.cos(az)) * Math.cos(el) + (a === 1 ? Math.sin(el) : 0)));
  const across = unit(cross([0, 1, 0], to)), up = cross(to, across);
  const place = (p) => [((dot(p, across) / REACH) * 0.5 + 0.5) * SIZE, ((dot(p, up) / REACH) * 0.5 + 0.5) * SIZE, dot(p, to)];
  const depth = new Float32Array(SIZE * SIZE).fill(-9);
  const placed = Array.from({ length: n }, (_, v) => place(point(v)));
  for (let t = 0; t < m; t += 3) {
    if ([0, 1, 2].some((k) => colour[index[t + k] * 4 + 3] < 128)) continue;
    const [a, b, c] = [0, 1, 2].map((k) => placed[index[t + k]]);
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-9) continue;
    const [x0, x1] = [Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), Math.min(SIZE - 1, Math.ceil(Math.max(a[0], b[0], c[0])))];
    const [y0, y1] = [Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), Math.min(SIZE - 1, Math.ceil(Math.max(a[1], b[1], c[1])))];
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const u = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
      const w = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
      if (u < -0.01 || w < -0.01 || u + w > 1.01) continue;
      const z = a[2] * u + b[2] * w + c[2] * (1 - u - w);
      if (z > depth[py * SIZE + px]) depth[py * SIZE + px] = z;
    }
  }
  const lit = new Float32Array(n), spread = (SOFT / REACH) * 0.5 * SIZE;
  for (let v = 0; v < n; v++) {
    const facing = [0, 1, 2].map((a) => normal[v * 4 + a] / 127);
    const [x, py, z] = place(point(v).map((p, a) => p + facing[a] * 0.014));
    let seen = 0;
    for (let i = 0; i < TAPS; i++) {
      const r = Math.sqrt((i + 0.5) / TAPS) * spread, turn = i * 2.39996;
      const tx = Math.round(x + Math.cos(turn) * r), ty = Math.round(py + Math.sin(turn) * r);
      if (tx < 0 || ty < 0 || tx >= SIZE || ty >= SIZE || depth[ty * SIZE + tx] < z + 0.004) seen++;
    }
    lit[v] = seen / TAPS;
  }
  return lit;
}

const [front, behind] = YAWS.map(lamp);
for (let v = 0; v < n; v++) {
  colour[v * 4 + 2] = Math.round(front[v] * 255);
  position[v * 4 + 3] = Math.round(behind[v] * 32767);
}
const length = 24 + n * 16 + Math.ceil((m * 2) / 4) * 4;
writeFileSync(file('body-lit.bin'), Buffer.from(data, 0, length));
const mean = (a) => (a.reduce((sum, x) => sum + x, 0) / n).toFixed(2);
console.log(`${n} vertices, ${m / 3} triangles, ${(length / 1e6).toFixed(2)} MB; lit ${mean(front)} facing you, ${mean(behind)} facing away`);
