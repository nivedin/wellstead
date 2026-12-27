/**
 * assets/body/body.bin made small for the web: only what the hero draws, one plane a channel, each value stored as its
 * step from the last, gzipped. hero.js reads it back (unpack there); a browser without DecompressionStream keeps the
 * still. Part of the model's face has its normals pointing inwards, which the app's shader forgives: turned out here.
 */
import { Buffer } from 'node:buffer';
import { gzipSync } from 'node:zlib';

const HEADER = 24;

export function pack(file, headBone) {
  const data = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  const view = new DataView(data);
  const n = view.getUint32(0, true);
  const m = view.getUint32(4, true);
  const place = [8, 12, 16, 20].map((at) => view.getFloat32(at, true)); // scale, then the centre
  const pos = new Int16Array(data, HEADER, n * 4);
  const nor = new Int8Array(data, HEADER + n * 8, n * 4).slice();
  const col = new Uint8Array(data, HEADER + n * 12, n * 4);
  const index = new Uint16Array(data, HEADER + n * 16, m);
  const at = HEADER + n * 16 + Math.ceil((m * 2) / 4) * 4;
  const bones = new Uint8Array(data, at, n * 4);
  const weights = new Uint8Array(data, at + n * 4, n * 4);

  const head = [];
  const mid = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    let w = 0;
    for (let k = 0; k < 4; k++) if (bones[i * 4 + k] === headBone) w += weights[i * 4 + k];
    if (w < 128 || col[i * 4 + 3] < 128) continue;
    head.push(i);
    for (let k = 0; k < 3; k++) mid[k] += pos[i * 4 + k];
  }
  for (const i of head) {
    let out = 0;
    for (let k = 0; k < 3; k++) out += (nor[i * 4 + k] / 127) * ((pos[i * 4 + k] - mid[k] / head.length) / 32767) * place[0];
    if (out < -0.012) for (let k = 0; k < 3; k++) nor[i * 4 + k] = -nor[i * 4 + k];
  }

  // The triangles that show, and their vertices in the order they come.
  const renamed = new Map();
  const triangles = [];
  for (let t = 0; t < m; t += 3) {
    const corners = [index[t], index[t + 1], index[t + 2]];
    if (corners.some((i) => col[i * 4 + 3] < 128)) continue;
    for (const i of corners) {
      if (!renamed.has(i)) renamed.set(i, renamed.size);
      triangles.push(renamed.get(i));
    }
  }
  const from = [...renamed.keys()];
  const shorts = (values) => {
    const low = Buffer.alloc(values.length);
    const high = Buffer.alloc(values.length);
    let last = 0;
    values.forEach((v, i) => {
      const step = (v - last) & 0xffff;
      const zigzag = step & 0x8000 ? ((~step & 0x7fff) << 1) | 1 : step << 1;
      last = v;
      low[i] = zigzag & 255;
      high[i] = zigzag >> 8;
    });
    return [low, high];
  };
  const bytes = (values) => {
    let last = 0;
    return Buffer.from(values.map((v) => { const step = (v - last) & 255; last = v; return step; }));
  };
  const top = Buffer.alloc(24);
  top.writeUInt32LE(from.length, 0);
  top.writeUInt32LE(triangles.length, 4);
  place.forEach((v, i) => top.writeFloatLE(v, 8 + i * 4));
  const planes = [top];
  for (let k = 0; k < 3; k++) planes.push(...shorts(from.map((i) => pos[i * 4 + k])));
  planes.push(...shorts(triangles));
  for (let k = 0; k < 4; k++) planes.push(bytes(from.map((i) => nor[i * 4 + k]))); // the fourth is the muscle
  planes.push(bytes(from.map((i) => Math.round((col[i * 4] + col[i * 4 + 1] + col[i * 4 + 2]) / 3))));
  for (let k = 0; k < 4; k++) planes.push(bytes(from.map((i) => bones[i * 4 + k])));
  for (let k = 0; k < 4; k++) planes.push(bytes(from.map((i) => weights[i * 4 + k])));
  return gzipSync(Buffer.concat(planes), { level: 9 });
}
