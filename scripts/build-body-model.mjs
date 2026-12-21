// Bakes the Gymmetry muscle map into assets/body/body.bin: one mesh, so the body is one draw call,
// with each vertex carrying the muscle it belongs to. The muscles are shells with gaps between
// them, so a solid core is grown underneath, which turns the gaps into grooves.
// See assets/body/LICENSE.md for the source.
//
//   node scripts/build-body-model.mjs path/to/muscles.glb
//
// The bones and weighting rules in assets/body/rig.json skin the mesh, so the app can move it.
//
// Layout, little-endian, 4-byte aligned:
//   uint32 vertexCount, uint32 indexCount
//   float32 scale, float32[3] center    position = stored / 32767 * scale + center
//   int16[4]  position per vertex       the last is padding
//   int8[4]   normal per vertex         the last is the muscle id
//   uint8[4]  colour per vertex         baked shading, then opacity
//   uint16[]  indices, padded to 4 bytes
//   uint8[4]  bones per vertex          indices into rig.json's bones
//   uint8[4]  weights per vertex        out of 255, summing to 255
import { readFileSync, writeFileSync } from 'node:fs';

/** Order matches `bodyMuscles` in src/lib/muscle-progress.ts. Id 0 is everything else. */
const muscles = [
  ['pec_major_lower', 'pec_major_upper'],
  ['upper_lats', 'lower_lats', 'upper_traps', 'mid_traps', 'lower_traps', 'rhomboids', 'erector_spinae', 'teres_major'],
  ['anterior_delt', 'lateral_delt', 'posterior_delt', 'rotator_cuff'],
  ['biceps', 'brachialis'],
  ['triceps_lateral', 'triceps_long', 'triceps_medial'],
  ['brachioradialis', 'forearm_extensors', 'forearm_flexors'],
  ['rectus_abdominis', 'obliques', 'transverse_abdominis', 'serratus_anterior'],
  ['rectus_femoris', 'vastus_group'],
  ['lateral_hamstrings', 'medial_hamstrings'],
  ['glute_max', 'glute_med'],
  ['adductors', 'hip_flexors'],
  ['gastrocnemius', 'soleus'],
];
const muscleId = new Map(muscles.flatMap((regions, i) => regions.map((region) => [region, i + 1])));

/** The core covers these, and they look spindly showing through. */
const leftOut = new Set(['context_bone']);

const CELL = 0.013;
/** Gaps up to twice this many cells are bridged in the trunk, and half of that elsewhere. */
const CLOSE_CELLS = 2;
/** Where the wide gaps are. Past it, closing would web the legs together and the arms to the ribs. */
const TRUNK = { bottom: -0.12, top: 0.62, halfWidth: 0.17 };
/** The head is solid already, and its hollows would fill in. */
const CHIN = 0.69;
/** How far below the muscles the core sits. */
const CORE_DEPTH_CELLS = 1;
const SMOOTHING_PASSES = 12;
/** Baked shading of the core, darker than the muscles so a gap reads as a groove. */
const CORE_SHADE = 0.55;

const glb = readFileSync(process.argv[2]);
const jsonLength = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString());
const bin = glb.subarray(20 + jsonLength + 8);

const componentArray = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const itemSize = { SCALAR: 1, VEC3: 3, VEC4: 4 };

function read(index) {
  const accessor = gltf.accessors[index];
  const view = gltf.bufferViews[accessor.bufferView];
  const Type = componentArray[accessor.componentType];
  const size = itemSize[accessor.type];
  const start = bin.byteOffset + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const values = new Type(bin.buffer.slice(start, start + accessor.count * size * Type.BYTES_PER_ELEMENT));
  return { values, size, max: Type === Uint8Array ? 255 : Type === Uint16Array ? 65535 : 1 };
}

const positions = [];
/** The model region each vertex came from, which decides the bones that may move it. */
const regions = [];
const normals = [];
const colors = [];
const indices = [];
const seen = new Set();

for (const node of gltf.nodes) {
  if (node.mesh == null) continue;
  seen.add(node.name);
  if (leftOut.has(node.name)) continue;
  const id = muscleId.get(node.name) ?? 0;
  for (const primitive of gltf.meshes[node.mesh].primitives) {
    const first = positions.length / 3;
    const position = read(primitive.attributes.POSITION);
    const normal = read(primitive.attributes.NORMAL);
    const color = read(primitive.attributes.COLOR_0);
    const count = position.values.length / 3;
    positions.push(...position.values);
    for (let i = 0; i < count; i++) regions.push(node.name);
    for (let i = 0; i < count; i++) {
      normals.push(normal.values[i * 3], normal.values[i * 3 + 1], normal.values[i * 3 + 2], id);
      for (let c = 0; c < 4; c++) {
        colors.push(c < color.size ? color.values[i * color.size + c] / color.max : 1);
      }
    }
    for (const index of read(primitive.indices).values) indices.push(index + first);
  }
}

for (const region of muscleId.keys()) {
  if (!seen.has(region)) throw new Error(`No ${region} in the model`);
}

addCore();
const skin = weigh(JSON.parse(readFileSync(new URL('../assets/body/rig.json', import.meta.url), 'utf8')));

const vertexCount = positions.length / 3;
const low = [Infinity, Infinity, Infinity];
const high = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < positions.length; i++) {
  low[i % 3] = Math.min(low[i % 3], positions[i]);
  high[i % 3] = Math.max(high[i % 3], positions[i]);
}
const center = low.map((value, axis) => (value + high[axis]) / 2);
const scale = Math.max(...low.map((value, axis) => (high[axis] - value) / 2));

if (vertexCount > 65535) throw new Error(`${vertexCount} vertices is too many for 16-bit indices`);

const header = 24;
const skinAt = header + vertexCount * 16 + Math.ceil((indices.length * 2) / 4) * 4;
const out = Buffer.alloc(skinAt + vertexCount * 8);
out.writeUInt32LE(vertexCount, 0);
out.writeUInt32LE(indices.length, 4);
out.writeFloatLE(scale, 8);
center.forEach((value, axis) => out.writeFloatLE(value, 12 + axis * 4));
const normalize = (value) => Math.round(Math.max(-1, Math.min(1, value)) * 127);
for (let v = 0; v < vertexCount; v++) {
  for (let axis = 0; axis < 3; axis++) {
    const stored = Math.round(((positions[v * 3 + axis] - center[axis]) / scale) * 32767);
    out.writeInt16LE(stored, header + v * 8 + axis * 2);
    out.writeInt8(normalize(normals[v * 4 + axis]), header + vertexCount * 8 + v * 4 + axis);
  }
  out.writeInt8(normals[v * 4 + 3], header + vertexCount * 8 + v * 4 + 3);
  for (let c = 0; c < 4; c++) {
    out.writeUInt8(Math.round(colors[v * 4 + c] * 255), header + vertexCount * 12 + v * 4 + c);
  }
}
indices.forEach((index, i) => out.writeUInt16LE(index, header + vertexCount * 16 + i * 2));
out.set(skin.bones, skinAt);
out.set(skin.weights, skinAt + vertexCount * 4);

/**
 * Each vertex's three nearest bones it may move with, by distance from the bone's surface with a
 * Gaussian falloff, as `scripts/body-rig/rig.py` weighs the same body in Blender. Blender is Z up and
 * faces -Y; this model is Y up and faces +Z.
 */
function weigh(rig) {
  const toModel = ([x, y, z]) => [x, z, -y];
  const bones = rig.bones.map((b) => ({ ...b, base: b.name.split('.')[0], side: b.name.split('.')[1], head: toModel(b.head), tail: toModel(b.tail) }));
  const allowedFor = (region) => rig.rules.find(([prefixes]) => prefixes.some((p) => region.startsWith(p)))?.[1] ?? rig.all;
  const count = positions.length / 3;
  const boneOut = new Uint8Array(count * 4);
  const weightOut = new Uint8Array(count * 4);
  const cache = new Map();
  for (let v = 0; v < count; v++) {
    const region = regions[v] ?? 'core';
    if (!cache.has(region)) cache.set(region, new Set(allowedFor(region)));
    const allowed = cache.get(region);
    const p = [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]];
    const side = p[0] >= 0 ? 'L' : 'R';
    const found = [];
    for (let j = 0; j < bones.length; j++) {
      const b = bones[j];
      if (!allowed.has(b.base) || (b.side && b.side !== side)) continue;
      const ab = b.tail.map((t, i) => t - b.head[i]);
      const ap = p.map((x, i) => x - b.head[i]);
      const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2)));
      const d = Math.max(0, Math.hypot(...ap.map((x, i) => x - t * ab[i])) - rig.radius[b.base]);
      const sigma = rig.sigma[b.base] ?? rig.defaultSigma;
      found.push({ j, d, w: Math.exp(-((d / sigma) ** 2)) });
    }
    found.sort((a, b) => b.w - a.w || a.d - b.d);
    let top = found.slice(0, 3);
    let total = top.reduce((s, f) => s + f.w, 0);
    if (total < 1e-6) {
      // Nothing near: wholly the nearest allowed bone.
      const nearest = found.reduce((a, b) => (b.d < a.d ? b : a));
      top = [{ ...nearest, w: 1 }];
      total = 1;
    }
    const bytes = top.map((f) => Math.round((f.w / total) * 255));
    bytes[0] += 255 - bytes.reduce((s, x) => s + x, 0);
    top.forEach((f, k) => {
      boneOut[v * 4 + k] = f.j;
      weightOut[v * 4 + k] = bytes[k];
    });
  }
  return { bones: boneOut, weights: weightOut };
}

/** Fills the body with voxels and adds their smoothed surface, as one more shaded piece of mesh. */
function addCore() {
  const pad = CLOSE_CELLS + 2;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    min[i % 3] = Math.min(min[i % 3], positions[i]);
    max[i % 3] = Math.max(max[i % 3], positions[i]);
  }
  const size = min.map((value, axis) => Math.ceil((max[axis] - value) / CELL) + pad * 2);
  const [nx, ny, nz] = size;
  const at = (x, y, z) => x + y * nx + z * nx * ny;
  const cellOf = (value, axis) => Math.floor((value - min[axis]) / CELL) + pad;

  // Mark every cell a triangle passes through.
  let filled = new Uint8Array(nx * ny * nz);
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => positions.slice(indices[t + k] * 3, indices[t + k] * 3 + 3));
    const reach = Math.max(...[0, 1, 2].map((i) => Math.hypot(a[i] - b[i], b[i] - c[i], c[i] - a[i])));
    const steps = Math.max(1, Math.ceil(reach / (CELL / 2)));
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps - i; j++) {
        const [u, v] = [i / steps, j / steps];
        const point = [0, 1, 2].map((axis) => a[axis] * (1 - u - v) + b[axis] * u + c[axis] * v);
        filled[at(cellOf(point[0], 0), cellOf(point[1], 1), cellOf(point[2], 2))] = 1;
      }
    }
  }

  const neighbours = [1, -1, nx, -nx, nx * ny, -nx * ny];
  const inTrunk = (x, y) => {
    const [wx, wy] = [min[0] + (x - pad) * CELL, min[1] + (y - pad) * CELL];
    return wy > TRUNK.bottom && wy < TRUNK.top && Math.abs(wx) < TRUNK.halfWidth;
  };
  const grow = (grid, value, trunkOnly = false) => {
    const next = grid.slice();
    for (let z = 1; z < nz - 1; z++) {
      for (let y = 1; y < ny - 1; y++) {
        for (let x = 1; x < nx - 1; x++) {
          if (trunkOnly && !inTrunk(x, y)) continue;
          const i = at(x, y, z);
          if (grid[i] !== value && neighbours.some((step) => grid[i + step] === value)) next[i] = value;
        }
      }
    }
    return next;
  };

  // Close the gaps, then flood each level in from outside: the trunk is open at the neck and the
  // pelvis, so it only encloses anything one horizontal slice at a time.
  for (let i = 0; i < CLOSE_CELLS; i++) filled = grow(filled, 1, i > 0);
  const outside = new Uint8Array(filled.length);
  const across = [1, -1, nx * ny, -nx * ny];
  for (let y = 0; y < ny; y++) {
    const stack = [at(0, y, 0)];
    outside[stack[0]] = 1;
    while (stack.length > 0) {
      const i = stack.pop();
      for (const step of across) {
        const next = i + step;
        const x = next - at(0, y, Math.floor(next / (nx * ny)));
        if (next < 0 || next >= filled.length || x < 0 || x >= nx) continue;
        if (Math.floor((next % (nx * ny)) / nx) !== y || outside[next] || filled[next]) continue;
        outside[next] = 1;
        stack.push(next);
      }
    }
  }
  let solid = outside.map((value) => 1 - value);
  for (let i = 1; i < CLOSE_CELLS; i++) solid = grow(solid, 0, true);
  for (let i = 0; i < 1 + CORE_DEPTH_CELLS; i++) solid = grow(solid, 0);
  const chinCell = cellOf(CHIN, 1);
  for (let z = 0; z < nz; z++) {
    for (let y = chinCell; y < ny; y++) solid.fill(0, at(0, y, z), at(nx - 1, y, z) + 1);
  }

  // Surface nets: a vertex in each cell the surface crosses, a quad across each crossed edge.
  const vertexOf = new Map();
  const core = [];
  const cellVertex = (x, y, z) => {
    const key = at(x, y, z);
    if (!vertexOf.has(key)) {
      vertexOf.set(key, core.length / 3);
      core.push(
        min[0] + (x + 1 - pad) * CELL,
        min[1] + (y + 1 - pad) * CELL,
        min[2] + (z + 1 - pad) * CELL,
      );
    }
    return vertexOf.get(key);
  };
  const quads = [];
  for (let z = 1; z < nz - 1; z++) {
    for (let y = 1; y < ny - 1; y++) {
      for (let x = 1; x < nx - 1; x++) {
        const here = solid[at(x, y, z)];
        const quad = (other, corners) => {
          if (here === other) return;
          const ring = corners.map(([cx, cy, cz]) => cellVertex(cx, cy, cz));
          quads.push(here ? ring : ring.reverse());
        };
        quad(solid[at(x + 1, y, z)], [[x, y - 1, z - 1], [x, y, z - 1], [x, y, z], [x, y - 1, z]]);
        quad(solid[at(x, y + 1, z)], [[x - 1, y, z - 1], [x - 1, y, z], [x, y, z], [x, y, z - 1]]);
        quad(solid[at(x, y, z + 1)], [[x - 1, y - 1, z], [x, y - 1, z], [x, y, z], [x - 1, y, z]]);
      }
    }
  }

  const coreCount = core.length / 3;
  const linked = Array.from({ length: coreCount }, () => new Set());
  for (const ring of quads) {
    ring.forEach((vertex, i) => {
      linked[vertex].add(ring[(i + 1) % 4]);
      linked[vertex].add(ring[(i + 3) % 4]);
    });
  }
  for (let pass = 0; pass < SMOOTHING_PASSES; pass++) {
    const next = core.slice();
    for (let v = 0; v < coreCount; v++) {
      for (let axis = 0; axis < 3; axis++) {
        let sum = 0;
        for (const other of linked[v]) sum += core[other * 3 + axis];
        next[v * 3 + axis] = (core[v * 3 + axis] + sum / linked[v].size) / 2;
      }
    }
    core.splice(0, core.length, ...next);
  }

  const coreNormals = new Float64Array(coreCount * 3);
  const first = positions.length / 3;
  for (const [a, b, c, d] of quads) {
    const p = (v, axis) => core[v * 3 + axis];
    const u = [0, 1, 2].map((axis) => p(c, axis) - p(a, axis));
    const w = [0, 1, 2].map((axis) => p(d, axis) - p(b, axis));
    const normal = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (const vertex of [a, b, c, d]) {
      for (let axis = 0; axis < 3; axis++) coreNormals[vertex * 3 + axis] += normal[axis];
    }
    indices.push(a + first, b + first, c + first, a + first, c + first, d + first);
  }
  for (let v = 0; v < coreCount; v++) {
    const [x, y, z] = [0, 1, 2].map((axis) => coreNormals[v * 3 + axis]);
    const length = Math.hypot(x, y, z) || 1;
    positions.push(core[v * 3], core[v * 3 + 1], core[v * 3 + 2]);
    normals.push(x / length, y / length, z / length, 0);
    colors.push(CORE_SHADE, CORE_SHADE, CORE_SHADE, 1);
  }
  console.log(`core: ${coreCount} vertices, ${quads.length * 2} triangles`);
}

writeFileSync(new URL('../assets/body/body.bin', import.meta.url), out);
console.log(`${vertexCount} vertices, ${indices.length / 3} triangles, ${out.length} bytes`);
console.log('bounds', low, high);
