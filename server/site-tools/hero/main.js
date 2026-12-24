/**
 * The hero: the app's 3D body and its barbell as dust, doing the app's own squat, overhead press and deadlift. It
 * scatters where the pointer goes and drifts back into shape. site.js loads this once the page has, over the still
 * (hero-<accent>.webp) of its first moment, and never with Reduce Motion.
 */
import {
  BufferAttribute, BufferGeometry, Color, CustomBlending, AdditiveBlending, DataTexture, DoubleSide, FloatType, GLSL3, HalfFloatType, MathUtils,
  Matrix4, Mesh, NearestFilter, NeutralToneMapping, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PerspectiveCamera, Points, RawShaderMaterial,
  RGBAFormat, Scene, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

import { propGeometries } from '@/components/body/prop-geometry';
import { accents } from '@/constants/accents';
import { phase, poseAt, repSeconds } from '@/lib/motion/clips';
import { BONE_COUNT, createPoser, heldProps } from '@/lib/motion/solver';

// eslint-disable-next-line import/no-unresolved -- build.mjs makes it, from the app's clips
import { LIFTS } from 'hero:lifts';
import { bodyFragment, bodyVertex, dustFragment, dustVertex, full, motesFragment, motesVertex, simulate, TRAIL } from './shaders.js';

const BONES = BONE_COUNT + 1; // and the bar
const STEEL = 20;
const IRON = 21;
const TO_MODEL = new Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1); // the clips are Z-up
const FROM_MODEL = TO_MODEL.clone().transpose();
/** How far the camera stands from each lift, and how high it looks. */
const REACH = [5.35, 6.2, 5.2];
const LOOK = [0.92, 1.16, 0.86];
const FOV = 21.2;
const YAW = 0.86;
/** The moment the still shows, in seconds into the squat; the dust starts there too. */
const FIRST = 2.72;
const REPS = 2;
const SPEED = 0.8;
const SWAP = 1.5;
/** How wide the pointer stirs, in halves of the stage's height. */
const STIR = 0.27;

/** pack.mjs's file, read back. */
async function unpack(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const data = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const view = new DataView(data);
  const n = view.getUint32(0, true);
  const m = view.getUint32(4, true);
  const [scale, ...mid] = [8, 12, 16, 20].map((at) => view.getFloat32(at, true));
  let at = 24;
  const shorts = (count, signed) => {
    const low = new Uint8Array(data, at, count);
    const high = new Uint8Array(data, at + count, count);
    at += count * 2;
    const out = new Int32Array(count);
    let last = 0;
    for (let i = 0; i < count; i++) {
      const z = low[i] | (high[i] << 8);
      last = (last + (z & 1 ? ~(z >> 1) : z >> 1)) & 0xffff;
      out[i] = signed ? (last << 16) >> 16 : last;
    }
    return out;
  };
  const bytes = () => {
    const from = new Uint8Array(data, at, n);
    at += n;
    const out = new Uint8Array(n);
    let last = 0;
    for (let i = 0; i < n; i++) out[i] = last = (last + from[i]) & 255;
    return out;
  };
  const xyz = [0, 1, 2].map(() => shorts(n, true));
  const index = shorts(m, false);
  const normals = [0, 1, 2, 3].map(bytes);
  const shade = bytes();
  const bones = [0, 1, 2, 3].map(bytes);
  const weights = [0, 1, 2, 3].map(bytes);
  const body = { pos: [], nor: [], mus: [], ao: [], si: [], sw: [], index: Array.from(index) };
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      body.pos.push(Math.max(xyz[k][i] / 32767, -1) * scale + mid[k]);
      body.nor.push(((normals[k][i] << 24) >> 24) / 127);
    }
    body.mus.push(normals[3][i]);
    body.ao.push(shade[i] / 255);
    const sum = weights[0][i] + weights[1][i] + weights[2][i] + weights[3][i] || 1;
    for (let k = 0; k < 4; k++) {
      body.si.push(bones[k][i]);
      body.sw.push(weights[k][i] / sum);
    }
  }
  return body;
}

/** The bar's shapes as more of the same mesh, on a bone of their own. */
function addBar(g) {
  let n = g.mus.length;
  for (const { material, geometry } of propGeometries('barbell')) {
    const p = geometry.getAttribute('position');
    const q = geometry.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      g.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      g.nor.push(q.getX(i), q.getY(i), q.getZ(i));
      g.mus.push(material === 'steel' ? STEEL : IRON);
      g.ao.push(1);
      g.si.push(BONE_COUNT, 0, 0, 0);
      g.sw.push(1, 0, 0, 0);
    }
    for (const i of geometry.index.array) g.index.push(i + n);
    n += p.count;
    geometry.dispose();
  }
  return g;
}

/** The same luck every time, so the still and the dust are the same picture. */
const luck = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** Points spread evenly over the surface, each with the skin it sits on. */
function sample(g, count) {
  const random = luck(7);
  const lists = [{ t: [], sum: [] }, { t: [], sum: [] }]; // the body, the bar
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let t = 0; t < g.index.length; t += 3) {
    a.fromArray(g.pos, g.index[t] * 3);
    b.fromArray(g.pos, g.index[t + 1] * 3).sub(a);
    c.fromArray(g.pos, g.index[t + 2] * 3).sub(a);
    const list = lists[g.mus[g.index[t]] >= STEEL ? 1 : 0];
    list.t.push(t);
    list.sum.push((list.sum[list.sum.length - 1] ?? 0) + b.cross(c).length());
  }
  const [P, N, I, W, R] = [0, 1, 2, 3, 4].map(() => new Float32Array(count * 4));
  for (let q = 0; q < count; q++) {
    const { t: tris, sum } = lists[q % 100 < 17 ? 1 : 0];
    const r = random() * sum[sum.length - 1];
    let lo = 0;
    let hi = sum.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (sum[m] < r) lo = m + 1;
      else hi = m;
    }
    let u = random();
    let v = random();
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    const w = [1 - u - v, u, v];
    const id = [0, 1, 2].map((k) => g.index[tris[lo] + k]);
    const top = w[0] > w[1] && w[0] > w[2] ? id[0] : w[1] > w[2] ? id[1] : id[2];
    for (let k = 0; k < 3; k++) {
      N[q * 4 + 3] += w[k] * g.ao[id[k]];
      for (let e = 0; e < 3; e++) {
        P[q * 4 + e] += w[k] * g.pos[id[k] * 3 + e];
        N[q * 4 + e] += w[k] * g.nor[id[k] * 3 + e];
      }
    }
    P[q * 4 + 3] = g.mus[top];
    for (let k = 0; k < 4; k++) {
      I[q * 4 + k] = g.si[top * 4 + k];
      W[q * 4 + k] = g.sw[top * 4 + k];
    }
    R[q * 4] = random();
  }
  return { P, N, I, W, R };
}

/**
 * Starts the dust on `canvas`, which covers `hero`, with the figure in `stage`'s box. Resolves once its first frame,
 * the still's picture, is drawn. `onStop` is told if the device can't keep it up. `manual` leaves the frames to the
 * caller (stills.mjs and the checks).
 */
export async function start({ canvas, hero, stage, body: url, accent, onStop = () => {}, manual = false }) {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const gl = renderer.getContext();
  const floats = gl.getExtension('EXT_color_buffer_float') ? FloatType : gl.getExtension('EXT_color_buffer_half_float') ? HalfFloatType : null;
  if (!floats) throw new Error('No float render targets');
  renderer.toneMapping = NeutralToneMapping;
  const mesh = addBar(await unpack(url));
  const small = !manual && matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  const SIZE = small ? 320 : 512;
  const COUNT = SIZE * SIZE;
  const samples = sample(mesh, COUNT);

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.5, 30);
  const texture = (data) => {
    const t = new DataTexture(data, SIZE, SIZE, RGBAFormat, FloatType);
    t.needsUpdate = true;
    return t;
  };
  const u = {
    uBones: { value: Array.from({ length: BONES }, () => new Matrix4()) },
    uTrail: { value: Array.from({ length: TRAIL }, () => new Vector4(9, 9, 0, STIR)) },
    uScr: { value: new Vector4(1, 1, 0, 0) },
    uTime: { value: 0 }, uBurst: { value: 0 }, uHeat: { value: new Float32Array(24) }, uPx: { value: 1 }, uYaw: { value: YAW },
    uClay: { value: new Color('#D9D3D6') }, uAcc: { value: new Color() }, uHot: { value: new Color() }, uGlow: { value: new Color() }, uCam: { value: new Vector3() },
    tP: { value: texture(samples.P) }, tN: { value: texture(samples.N) }, tI: { value: texture(samples.I) }, tW: { value: texture(samples.W) }, tR: { value: texture(samples.R) },
    tOff: { value: null }, tVel: { value: null },
  };

  // The dust's motion, kept in two textures that take turns.
  const target = () => new WebGLRenderTarget(SIZE, SIZE, { count: 2, type: floats, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
  let ping = target();
  let pong = target();
  const cover = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const sim = new RawShaderMaterial({
    glslVersion: GLSL3, depthTest: false, depthWrite: false, vertexShader: full, fragmentShader: simulate(BONES),
    uniforms: { ...u, uDt: { value: 0 }, uVP: { value: new Matrix4() }, uRight: { value: new Vector3() }, uUp: { value: new Vector3() }, uPush: { value: new Vector2() } },
  });
  const simScene = new Scene();
  const simCamera = new OrthographicCamera();
  const always = (object, order = 0) => Object.assign(object, { frustumCulled: false, renderOrder: order });
  simScene.add(always(new Mesh(cover, sim)));

  // What is drawn: the unseen body, the dust, and a little more of it in the air.
  const solid = new BufferGeometry();
  solid.setIndex(mesh.index);
  solid.setAttribute('position', new BufferAttribute(new Float32Array(mesh.pos), 3));
  solid.setAttribute('normal', new BufferAttribute(new Float32Array(mesh.nor), 3));
  solid.setAttribute('aI', new BufferAttribute(new Float32Array(mesh.si), 4));
  solid.setAttribute('aW', new BufferAttribute(new Float32Array(mesh.sw), 4));
  scene.add(always(new Mesh(solid, new RawShaderMaterial({
    glslVersion: GLSL3, side: DoubleSide, colorWrite: false, uniforms: { ...u }, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 60,
    vertexShader: bodyVertex(BONES), fragmentShader: bodyFragment(BONES),
  })), 1));
  const ids = new Float32Array(COUNT * 2);
  for (let i = 0; i < COUNT; i++) {
    ids[i * 2] = i % SIZE;
    ids[i * 2 + 1] = Math.floor(i / SIZE);
  }
  const points = new BufferGeometry().setAttribute('id', new BufferAttribute(ids, 2));
  points.setDrawRange(0, COUNT);
  scene.add(always(new Points(points, new RawShaderMaterial({
    glslVersion: GLSL3, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    uniforms: { ...u }, vertexShader: dustVertex(BONES), fragmentShader: dustFragment,
  })), 5));
  const random = luck(11);
  const air = new Float32Array(900 * 3);
  for (let i = 0; i < air.length; i += 3) air.set([(random() - 0.5) * 6, random() * 3 - 0.3, (random() - 0.5) * 5], i);
  const motes = always(new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(air, 3)), new RawShaderMaterial({
    glslVersion: GLSL3, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uTime: u.uTime, uPx: u.uPx, uHot: u.uHot },
    vertexShader: motesVertex, fragmentShader: motesFragment,
  })), 4);
  scene.add(motes);

  const composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new Vector2(1, 1), 0.38, 0.75, 0.75));
  composer.addPass(new OutputPass());

  // Where the stage is on the canvas. The camera is the stage's; the canvas shows as much more of it as it's bigger.
  let sharp = 1;
  let box = null;
  let stageW = 1;
  let stageH = 1;
  const measure = () => {
    box = canvas.getBoundingClientRect();
    const at = stage.getBoundingClientRect();
    const W = Math.max(1, box.width);
    const H = Math.max(1, box.height);
    stageW = Math.max(1, at.width);
    stageH = Math.max(1, at.height);
    const left = at.left - box.left;
    const top = at.top - box.top;
    const ratio = manual ? devicePixelRatio : Math.max(1, Math.min(devicePixelRatio, 2, Math.sqrt(4e6 / (W * H))) * sharp);
    renderer.setPixelRatio(ratio);
    renderer.setSize(W, H, false);
    composer.setPixelRatio(ratio);
    composer.setSize(W, H);
    camera.aspect = stageW / stageH;
    camera.setViewOffset(stageW, stageH, -left, -top, W, H);
    u.uScr.value.set(W / stageH, H / stageH, (W - 2 * left - stageW) / stageH, (2 * top + stageH - H) / stageH);
    u.uPx.value = ratio * 5.4 * (stageH / 700);
  };

  // The pointer, its trail, and the stir the hero gives itself when nobody does.
  const P = { x: 9, y: 9, on: false, sx: 9, sy: 9, vx: 0, vy: 0, last: -9, seen: false };
  const trail = u.uTrail.value;
  let slot = 1;
  let tx = 9;
  let ty = 9;
  const ghost = { from: 0, until: 0, next: 1.6, a: [0, 0], b: [0, 0] };
  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    const at = u.uScr.value;
    const x = (((e.clientX - r.left) / r.width) * 2 - 1) * at.x + at.z;
    const y = (1 - ((e.clientY - r.top) / r.height) * 2) * at.y + at.w;
    if (!P.seen || (!P.on && trail[0].z < 0.05)) [P.sx, P.sy] = [x, y];
    Object.assign(P, { x, y, on: true, last: clock, seen: true });
    ghost.until = 0;
  };
  const leave = () => { P.on = false; };
  const lift = (e) => { if (e.pointerType !== 'mouse') leave(); };
  hero.addEventListener('pointermove', point, { passive: true });
  hero.addEventListener('pointerleave', leave);
  hero.addEventListener('pointercancel', leave);
  hero.addEventListener('pointerup', lift);

  function wander() {
    if (manual) return;
    if (P.seen && clock - P.last < 6) {
      ghost.next = clock + 3;
      return;
    }
    if (!ghost.until && clock > ghost.next && clock - swapAt > 2.5) {
      const side = Math.random() < 0.5 ? -1 : 1;
      ghost.a = [side * 0.85, (Math.random() - 0.25) * 0.8];
      ghost.b = [-side * 0.65, (Math.random() - 0.6) * 0.9];
      ghost.from = clock;
      ghost.until = clock + 1.9;
      [P.sx, P.sy] = ghost.a;
    }
    if (!ghost.until) return;
    const t = (clock - ghost.from) / 1.9;
    if (t >= 1) {
      ghost.until = 0;
      ghost.next = clock + 5;
      P.on = false;
      return;
    }
    const e = t * t * (3 - 2 * t);
    P.on = true;
    P.x = ghost.a[0] + (ghost.b[0] - ghost.a[0]) * e;
    P.y = ghost.a[1] + (ghost.b[1] - ghost.a[1]) * e + Math.sin(t * Math.PI) * 0.16;
  }
  function stir(dt) {
    wander();
    const [ox, oy] = [P.sx, P.sy];
    const k = 1 - Math.exp(-dt * 13);
    P.sx += (P.x - P.sx) * k;
    P.sy += (P.y - P.sy) * k;
    P.vx += ((P.sx - ox) / dt - P.vx) * 0.25;
    P.vy += ((P.sy - oy) / dt - P.vy) * 0.25;
    trail[0].set(P.sx, P.sy, MathUtils.damp(trail[0].z, P.on ? 1 : 0, P.on ? 7 : 2.8, dt), STIR);
    if (P.on && Math.hypot(P.sx - tx, P.sy - ty) > STIR * 0.32) {
      trail[slot].set(P.sx, P.sy, 0.9, STIR * 0.84);
      [tx, ty] = [P.sx, P.sy];
      slot = (slot % (TRAIL - 1)) + 1;
    }
    for (let i = 1; i < TRAIL; i++) trail[i].z = Math.max(0, trail[i].z - dt * 1.15);
  }

  // The lifts.
  const poser = createPoser();
  const lifts = LIFTS.map(({ clip, heat }) => ({ clip, heat, secs: repSeconds(clip), at: heldProps(clip)[0].at }));
  const inverse = poser.restInverse.map((m) => m.clone().multiply(FROM_MODEL));
  const solve = (l, t, out) => {
    poser.solve(l.clip, poseAt(l.clip, phase(l.clip, t).p));
    for (let i = 0; i < BONE_COUNT; i++) out[i].multiplyMatrices(TO_MODEL, poser.posed[i]).multiply(inverse[i]);
    out[BONE_COUNT].multiplyMatrices(TO_MODEL, poser.held[l.at]);
  };
  const before = Array.from({ length: BONES }, () => new Matrix4());

  const wanted = { uAcc: new Color(), uHot: new Color(), uGlow: new Color() };
  const setAccent = (name) => {
    const a = accents[name] ?? accents.burgundy;
    wanted.uAcc.set(a.dark);
    wanted.uHot.set(a.gradient.low);
    wanted.uGlow.set(a.gradient.right);
  };

  let clock = 0;
  let current = 0;
  let from = 0;
  let liftT = FIRST;
  let swapAt = -9;
  let yaw = YAW;

  function step(dt) {
    clock += dt;
    u.uTime.value = clock;
    const swapping = clock - swapAt < SWAP;
    liftT += dt * SPEED;
    if (!swapping && liftT > lifts[current].secs * REPS) {
      from = current;
      current = (current + 1) % lifts.length;
      swapAt = clock;
      liftT = -SWAP * SPEED * 0.8;
    }
    const s = MathUtils.clamp((clock - swapAt) / SWAP, 0, 1);
    const mix = MathUtils.smoothstep(s, 0.12, 0.72);
    const bones = u.uBones.value;
    solve(lifts[current], Math.max(0, liftT), bones);
    if (mix < 1) {
      solve(lifts[from], lifts[from].secs * REPS, before);
      for (let i = 0; i < BONES; i++) for (let e = 0; e < 16; e++) bones[i].elements[e] = before[i].elements[e] * (1 - mix) + bones[i].elements[e] * mix;
    }
    for (let i = 0; i < 24; i++) u.uHeat.value[i] = lifts[from].heat[i] * (1 - mix) + lifts[current].heat[i] * mix;
    u.uBurst.value = s < 1 ? Math.sin(Math.PI * Math.pow(s, 0.8)) * 1.1 : 0;
    stir(dt);
    for (const [name, colour] of Object.entries(wanted)) u[name].value.lerp(colour, 1 - Math.exp(-dt * 9));

    const [px, py] = P.seen ? [MathUtils.clamp(P.sx, -2, 2), MathUtils.clamp(P.sy, -1, 1)] : [0, 0];
    yaw += (YAW + Math.sin(clock * 0.16) * 0.2 + px * 0.1 - yaw) * Math.min(1, dt * 2);
    const far = REACH[from] * (1 - mix) + REACH[current] * mix;
    const look = LOOK[from] * (1 - mix) + LOOK[current] * mix;
    const pitch = 0.1 + py * 0.03;
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * far, look + Math.sin(pitch) * far, Math.cos(yaw) * Math.cos(pitch) * far);
    camera.lookAt(0, look, 0);
    camera.updateMatrixWorld();
    u.uCam.value.copy(camera.position);
    u.uYaw.value = yaw;
    const v = sim.uniforms;
    v.uDt.value = Math.min(dt, 1 / 40);
    v.uVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    v.uRight.value.setFromMatrixColumn(camera.matrixWorld, 0);
    v.uUp.value.setFromMatrixColumn(camera.matrixWorld, 1);
    v.uPush.value.set(P.vx, P.vy).clampLength(0, 4);
    u.tOff.value = ping.textures[0];
    u.tVel.value = ping.textures[1];
    renderer.setRenderTarget(pong);
    renderer.render(simScene, simCamera);
    renderer.setRenderTarget(null);
    [ping, pong] = [pong, ping];
    u.tOff.value = ping.textures[0];
    u.tVel.value = ping.textures[1];
  }

  // Slower than about 40 frames a second for a second and a half: fewer pixels, then less dust. Under 22 with the least
  // of both, the still again. (Low Power Mode holds iPhones at 30, which is fine.)
  const LEVELS = [[1, 1], [0.75, 1], [0.62, 0.7], [0.5, 0.45]];
  let level = 0;
  let count = -20;
  let spent = 0;
  function judge(ms) {
    if (++count <= 0) return;
    spent += ms;
    if (count < 60) return;
    const average = spent / count;
    count = 0;
    spent = 0;
    if (average < 25) return;
    if (level < LEVELS.length - 1) {
      level++;
      count = -20;
      sharp = LEVELS[level][0];
      points.setDrawRange(0, Math.floor(COUNT * LEVELS[level][1]));
      measure();
    } else if (average > 45) {
      stop();
      onStop();
    }
  }

  let running = false;
  let frame = 0;
  let previous = 0;
  function tick(now) {
    frame = requestAnimationFrame(tick);
    const ms = now - previous;
    if (ms < 12) return; // a 120 Hz screen gets every other frame
    previous = now;
    step(Math.min(0.05, ms / 1000));
    composer.render();
    if (!document.hidden) judge(Math.min(ms, 200));
  }
  function run(on) {
    if (on === running || stopped) return;
    running = on;
    cancelAnimationFrame(frame);
    if (!on) return;
    previous = performance.now();
    count = -20;
    spent = 0;
    frame = requestAnimationFrame(tick);
  }
  let stopped = false;
  function stop() {
    run(false);
    stopped = true;
    resized.disconnect();
    hero.removeEventListener('pointermove', point);
    hero.removeEventListener('pointerleave', leave);
    hero.removeEventListener('pointercancel', leave);
    hero.removeEventListener('pointerup', lift);
    renderer.dispose();
    renderer.forceContextLoss();
  }
  canvas.addEventListener('webglcontextlost', () => {
    if (stopped) return;
    stop();
    onStop();
  });
  const resized = new ResizeObserver(() => {
    if (stopped) return;
    measure();
    if (!running && !manual) composer.render();
  });

  measure();
  setAccent(accent);
  const colourNow = () => { for (const [name, colour] of Object.entries(wanted)) u[name].value.copy(colour); };
  colourNow();
  motes.visible = !manual;
  for (const t of [ping, pong]) {
    renderer.setRenderTarget(t);
    renderer.clear();
  }
  renderer.setRenderTarget(null);
  step(1e-4);
  // Its shaders are compiled before the first frame is asked for, off the main thread where the browser can.
  await Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(simScene, simCamera)]);
  composer.render();
  resized.observe(hero);
  resized.observe(stage);

  return {
    run,
    stop,
    setAccent,
    /** For the stills and the checks. */
    test: {
      step, colour: colourNow, render: () => composer.render(),
      state() {
        const b = new Float32Array(COUNT * 4);
        if (floats === FloatType) renderer.readRenderTargetPixels(ping, 0, 0, SIZE, SIZE, b, undefined, 0);
        const far = [];
        let bad = 0;
        for (let i = 0; i < b.length; i += 4) {
          const d = Math.hypot(b[i], b[i + 1], b[i + 2]);
          if (!Number.isFinite(d)) bad++;
          else if (d > 0.03) far.push(d);
        }
        far.sort((x, y) => x - y);
        return { clock, lift: current, liftT, running, stopped, level, ghost: ghost.until > 0, bad, adrift: far.length / COUNT, p95: far[Math.floor(far.length * 0.95)] ?? 0, size: [canvas.width, canvas.height] };
      },
    },
  };
}
