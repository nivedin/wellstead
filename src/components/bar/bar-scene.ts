import type { ExpoWebGLRenderingContext } from 'expo-gl';
import { Color, DoubleSide, GLSL3, Group, type Matrix4, Mesh, PerspectiveCamera, RawShaderMaterial, Scene, Vector2, Vector3, WebGLRenderer, type BufferGeometry } from 'three';

import { canvasOf, createSmoothing } from '@/components/body/body-scene';
import { createOffscreen } from '@/components/body/offscreen';
import { freeNow, nextFrame } from '@/lib/gl';
import { STEEL_EVERY } from '@/lib/streak';

import { collarShape, dishShape, hubShape, moonShape, partShape, PLATE, plateShape, rimShape, rodShape, tickShape, wordsRound } from './bar-shape';

/** The streak as a loaded bar: a plate for each week, this week's in as many parts as the plan has workouts. */
export type BarLoad = {
  /** Whole weeks. */
  weeks: number;
  /** This week's workouts, and how many are done. None once the week is finished: its plate is one of `weeks`. */
  parts: number;
  done: number;
  /** After a missed week the bar is dark until the next is finished. */
  paused: boolean;
};

/**
 * A day of the week as a plate: trained, whole with a tick; rest, bare metal with a moon; or still an
 * empty rim. `lit` is today, its rim in the accent.
 */
export type DayPlate = { day: 'done' | 'rest' | 'open' | 'plain'; lit: boolean; dark: boolean };

/** `paint` for the weeks, `bright` for what's done of this one, `behind` for the light at the back. */
export type BarLook = { paint: string; bright: string; behind: string };

/** The most plates drawn: a bar holds no more, and the number says the rest. */
const MOST_PLATES = 12;
/** Bare sleeve past the last plate. */
const SLEEVE = 0.1;
const LAMPS = 5;
const rad = Math.PI / 180;

const vertexShader = /* glsl */ `
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
in vec3 position;
in vec3 normal;
in float open;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vLocal;
out float vOpen;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vLocal = position;
  vNormal = transpose(inverse(mat3(modelMatrix))) * normal;
  vOpen = open;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const fragmentShader = /* glsl */ `
precision highp float;
uniform vec3 cameraPosition;
uniform vec3 lampAt[${LAMPS}], lampU[${LAMPS}], lampV[${LAMPS}], lampCol[${LAMPS}];
uniform vec2 lampSize[${LAMPS}];
uniform vec3 base;
uniform float metal, rough, coat, glow, exposure;
uniform vec2 gaps; // how far the next plate is on the outer side and the inner; 0 for none
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
in float vOpen;
out vec4 outColor;

float softBox(float at, float blur) {
  return smoothstep(1.0 + blur, 1.0 - blur, abs(at)) * min(1.0, 1.0 / blur);
}

/** The lamps as a surface this rough mirrors them. */
vec3 mirrored(vec3 r, float spread) {
  // The room behind the lamps, which bare metal can't do without: pale above, dark at the floor, a band of light at eye height.
  float above = smoothstep(-0.5, 0.9, r.y);
  float band = exp(-pow((r.y - 0.12) / (0.16 + spread), 2.0));
  vec3 sum = vec3(0.012) + metal * metal * metal * vec3(0.95, 0.97, 1.0) * (0.012 + 0.15 * above * above + 0.13 * band);
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 facing = cross(lampU[i], lampV[i]);
    float along = dot(r, facing);
    float t = dot(lampAt[i] - vWorld, facing) / along;
    if (t <= 0.0) continue;
    vec3 hit = vWorld + r * t - lampAt[i];
    vec2 half_ = lampSize[i] * 0.5;
    // Never quite sharp: a hard edge crawls as the bar turns.
    vec2 blur = max(spread * t / half_, 0.12);
    float seen = softBox(dot(hit, lampU[i]) / half_.x, blur.x) * softBox(dot(hit, lampV[i]) / half_.y, blur.y);
    sum += lampCol[i] / (3.14159 * lampSize[i].x * lampSize[i].y) * seen;
  }
  return sum;
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  if (dot(n, v) < 0.0) n = -n;
  float nv = max(dot(n, v), 0.0);

  // Between two plates the light only reaches as deep as the gap is wide.
  float gap = n.x > 0.0 ? gaps.x : gaps.y;
  float deep = max(${PLATE.radius.toFixed(4)} - length(vLocal.yz), 0.0);
  float occ = vOpen;
  if (gap > 0.0) occ *= mix(1.0, gap / (gap + 5.0 * deep), smoothstep(0.0, 0.7, abs(n.x)));

  vec3 lit = vec3(0.012 * 3.14159);
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 to = lampAt[i] - vWorld;
    float d2 = dot(to, to);
    vec3 l = to / sqrt(d2);
    float across = max(-dot(l, cross(lampU[i], lampV[i])), 0.0);
    lit += lampCol[i] * max(dot(n, l), 0.0) * across / (3.14159 * d2);
  }
  float a = rough * rough;
  vec3 r = reflect(-v, n);
  vec3 f0 = mix(vec3(0.04), base, metal);
  vec3 f = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
  vec3 c = base * (1.0 - metal) * lit / 3.14159;
  c += f * mirrored(r, a * 1.7);
  c += (0.04 + 0.96 * pow(1.0 - nv, 5.0)) * coat * mirrored(r, 0.03);
  c = c * occ + base * glow;

  // As film takes it: deeper shadows, and highlights that ease off.
  c *= exposure;
  c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);
  outColor = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}`;

type Finish = { color: string; metal: number; rough: number; coat: number; glow?: number };
const steel: Finish = { color: '#D6D8DE', metal: 1, rough: 0.3, coat: 0 };
const chrome: Finish = { color: '#D8DAE0', metal: 1, rough: 0.16, coat: 0 };
const black: Finish = { color: '#2A2A30', metal: 0.6, rough: 0.34, coat: 0.5 };
/** Letters on a plate as pale as they are. */
const ink: Finish = { color: '#1B1B20', metal: 0.3, rough: 0.4, coat: 0.4 };
const ghost: Finish = { color: '#2B2B32', metal: 0.35, rough: 0.3, coat: 0.5 };

/** A lamp: where, what it points at, how wide and tall, its power and its colour. */
type Lamp = [at: Vector3, aim: Vector3, width: number, height: number, power: number, color: string];

export function createBar() {
  const scene = new Scene();
  const load = new Group();
  scene.add(load);
  const camera = new PerspectiveCamera(20, 1, 0.1, 12);
  const lamps = {
    lampAt: { value: Array.from({ length: LAMPS }, () => new Vector3()) },
    lampU: { value: Array.from({ length: LAMPS }, () => new Vector3()) },
    lampV: { value: Array.from({ length: LAMPS }, () => new Vector3()) },
    lampCol: { value: Array.from({ length: LAMPS }, () => new Vector3()) },
    lampSize: { value: Array.from({ length: LAMPS }, () => new Vector2()) },
    exposure: { value: 0.95 },
  };
  const shapes = { plate: plateShape(), hub: hubShape(), collar: collarShape(), shaft: rodShape(0.0145, -1.6, -0.02) };
  /** Shapes that depend on the load, let go when it changes. */
  let own: BufferGeometry[] = [];
  /**
   * The last load's materials, let go only once the next has drawn: the shader goes with the last material
   * using it, and would be compiled again just as a plate lands.
   */
  let retired: RawShaderMaterial[] = [];
  /** Where the outermost plate begins, and where the sleeve ends. */
  let outer = 0;
  let end = 0;
  /** The plate or part put on last, and what's written on it. */
  let latest: Mesh | null = null;

  function add(shape: BufferGeometry, finish: Finish, x: number, gaps: [number, number] = [0, 0]) {
    const color = new Color(finish.color);
    const material = new RawShaderMaterial({
      vertexShader,
      fragmentShader,
      glslVersion: GLSL3,
      side: DoubleSide,
      uniforms: {
        ...lamps,
        base: { value: new Vector3(color.r, color.g, color.b) },
        metal: { value: finish.metal },
        rough: { value: finish.rough },
        coat: { value: finish.coat },
        glow: { value: finish.glow ?? 0 },
        gaps: { value: new Vector2(...gaps) },
      },
    });
    const mesh = new Mesh(shape, material);
    mesh.position.x = x;
    mesh.frustumCulled = false;
    load.add(mesh);
    return mesh;
  }

  function write(words: { shape: BufferGeometry; place: Matrix4 }[], finish: Finish, x: number) {
    for (const { shape, place } of words) {
      const mesh = add(shape, finish, 0);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(place);
      mesh.matrix.elements[12] += x;
    }
  }

  function clear() {
    retired.forEach((material) => material.dispose());
    retired = (load.children as Mesh[]).map((mesh) => mesh.material as RawShaderMaterial);
    load.clear();
    own.forEach((shape) => shape.dispose());
    own = [];
    latest = null;
  }

  function light(look: BarLook) {
    const middle = new Vector3(outer * 0.5, 0, 0);
    const face = new Vector3(outer, 0, 0);
    const all: Lamp[] = [
      // The long softbox over the plates' edges, one raking down the outer face, one that face mirrors
      // towards you, the accent behind, and a little from below.
      [new Vector3(middle.x + 0.1, 1.15, 0.55), middle, 1.5, 0.28, 26, '#FFF1E6'],
      [new Vector3(outer + 0.75, 1, 0.35), face, 0.35, 0.9, 9, '#FFF1E6'],
      [new Vector3(outer + 1, 0.45, -1.05), face, 0.5, 0.8, 7, '#FFE6EA'],
      [new Vector3(-0.5, 0.5, -1.2), middle, 0.5, 1.4, 40, look.behind],
      [new Vector3(0.6, -0.7, 1.4), middle, 1.2, 1.2, 3, '#8FA0C0'],
    ];
    all.forEach(([at, aim, width, height, power, tint], i) => {
      const to = aim.clone().sub(at).normalize();
      const u = new Vector3().crossVectors(to, new Vector3(0, 1, 0)).normalize();
      const color = new Color(tint);
      lamps.lampAt.value[i].copy(at);
      lamps.lampU.value[i].copy(u);
      // u × v points the way the lamp does.
      lamps.lampV.value[i].crossVectors(to, u);
      lamps.lampSize.value[i].set(width, height);
      lamps.lampCol.value[i].set(color.r, color.g, color.b).multiplyScalar(power);
    });
  }

  function setLoad({ weeks, parts, done, paused }: BarLoad, look: BarLook) {
    clear();
    lamps.exposure.value = 0.95;
    const dim = paused ? 0.32 : 1;
    const shade = (color: string) => `#${new Color(color).multiplyScalar(dim).getHexString()}`;
    const paint: Finish = { color: shade(look.paint), metal: 0.55, rough: 0.4, coat: paused ? 0.2 : 0.35 };
    const bright: Finish = { color: look.bright, metal: 0.5, rough: 0.4, coat: 0.35, glow: 0.06 };
    const dimSteel = { ...steel, color: shade(steel.color) };

    const drawn = Math.min(weeks, MOST_PLATES);
    const between = PLATE.step - PLATE.thickness;
    const thisWeek = parts > 0;
    for (let i = 0; i < drawn; i++) {
      const week = weeks - drawn + i + 1;
      const isLast = i === drawn - 1 && !thisWeek;
      const finish = week % STEEL_EVERY === 0 ? dimSteel : paint;
      const mesh = add(shapes.plate, finish, i * PLATE.step, [isLast ? 0 : between, i === 0 ? 0 : between]);
      add(shapes.hub, chrome, i * PLATE.step);
      if (isLast) {
        latest = mesh;
        const along = PLATE.thickness - 0.0095;
        const lettering = finish === dimSteel ? ink : steel;
        write(wordsRound('WELLSTEAD', { radius: 0.126, size: 0.05, along }), lettering, i * PLATE.step);
        write(wordsRound(`WEEK ${weeks}`, { radius: 0.126, size: 0.05, along, under: true }), lettering, i * PLATE.step);
      }
    }
    outer = Math.max(0, drawn - (thisWeek ? 0 : 1)) * PLATE.step;
    if (thisWeek) {
      add(shapes.hub, chrome, outer);
      for (let part = 0; part < parts; part++) {
        const shape = partShape(part, parts);
        own.push(shape);
        const mesh = add(shape, part < done ? bright : ghost, outer, [0, drawn > 0 ? between : 0]);
        if (part === done - 1) latest = mesh;
      }
    }
    end = outer + PLATE.step + SLEEVE;
    const sleeve = rodShape(0.025, -0.04, end);
    own.push(sleeve);
    add(sleeve, steel, 0);
    add(shapes.collar, chrome, -0.024);
    add(shapes.shaft, steel, 0);
    light(look);
  }

  /** A plate on its own, to keep: `weeks` over its middle. */
  function setMedal(weeks: number, metal: Finish, look: BarLook) {
    clear();
    lamps.exposure.value = 1.7;
    const lettering = metal === black ? steel : ink;
    outer = 0;
    end = 0;
    add(shapes.plate, metal, 0);
    add(shapes.hub, metal, 0);
    const along = PLATE.thickness - 0.0095;
    write(wordsRound(String(weeks), { radius: 0.122, size: 0.092, along }), lettering, 0);
    write(wordsRound('WEEKS', { radius: 0.126, size: 0.05, along, under: true }), lettering, 0);
    light(look);
  }

  function setDay({ day, lit, dark }: DayPlate, look: BarLook) {
    clear();
    lamps.exposure.value = dark ? 1.15 : 1.3;
    const paint: Finish = { color: look.paint, metal: 0.55, rough: 0.36, coat: 0.4, glow: dark ? 0.35 : 0.2 };
    const bright: Finish = { color: look.bright, metal: 0.4, rough: 0.4, coat: 0.4, glow: 0.5 };
    const bare: Finish = dark
      ? { color: '#3A3A42', metal: 0.4, rough: 0.42, coat: 0.3 }
      : { color: '#D9D9E0', metal: 0, rough: 0.5, coat: 0.3, glow: 0.35 };
    // Nothing fills it, so the rim alone has to be seen.
    const empty: Finish = dark ? { ...bare, color: '#6A6A76' } : { ...bare, color: '#B4B4C0' };
    const mark: Finish = dark ? steel : { color: '#8A8A96', metal: 0.2, rough: 0.4, coat: 0.3 };
    outer = 0;
    end = 0;
    const [rim, dish] = [rimShape(), dishShape()];
    own.push(rim, dish);
    add(rim, lit ? bright : { done: paint, plain: paint, rest: bare, open: empty }[day], 0);
    if (day !== 'open') add(dish, day === 'rest' ? bare : paint, 0);
    if (day === 'done' || day === 'rest') {
      const sign = day === 'done' ? tickShape() : moonShape();
      own.push(sign);
      add(sign, day === 'done' ? { ...steel, color: '#FFFFFF', glow: 0.9 } : mark, 0);
    }
    light(look);
  }

  /** Looks from `azimuth` round from the bar's end, `elevation` up, both in degrees, as near as keeps the plates and sleeve within `margin` of the edges. */
  function frame(azimuth: number, elevation: number, aspect: number, margin = 0.06) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const from = new Vector3(
      Math.cos(azimuth * rad) * Math.cos(elevation * rad),
      Math.sin(elevation * rad),
      Math.sin(azimuth * rad) * Math.cos(elevation * rad),
    );
    const edge: Vector3[] = end > 0 ? [new Vector3(end, 0.025, 0), new Vector3(end, -0.025, 0)] : [];
    for (let i = 0; i < 32; i++) {
      const [y, z] = [Math.cos((i / 16) * Math.PI) * PLATE.radius, Math.sin((i / 16) * Math.PI) * PLATE.radius];
      edge.push(new Vector3(0, y, z), new Vector3(outer + PLATE.thickness, y, z));
    }
    const target = new Vector3(outer / 2, 0, 0);
    let distance = 2;
    for (let pass = 0; pass < 10; pass++) {
      camera.position.copy(target).addScaledVector(from, distance);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const seen = edge.map((p) => p.clone().project(camera));
      const [left, right] = [Math.min(...seen.map((p) => p.x)), Math.max(...seen.map((p) => p.x))];
      const [low, high] = [Math.min(...seen.map((p) => p.y)), Math.max(...seen.map((p) => p.y))];
      const tall = Math.tan((camera.fov / 2) * rad) * distance;
      target
        .addScaledVector(new Vector3().setFromMatrixColumn(camera.matrixWorld, 0), ((left + right) / 2) * tall * aspect)
        .addScaledVector(new Vector3().setFromMatrixColumn(camera.matrixWorld, 1), ((low + high) / 2) * tall);
      distance *= Math.max(right - left, high - low) / (2 * (1 - margin));
    }
    camera.position.copy(target).addScaledVector(from, distance);
    camera.lookAt(target);
  }

  return {
    scene,
    camera,
    setLoad,
    setMedal,
    setDay,
    frame,
    latest: () => latest,
    dispose() {
      clear();
      retired.forEach((material) => material.dispose());
      Object.values(shapes).forEach((shape) => shape.dispose());
    },
  };
}

/** What a milestone's plate is made of. Past a year, gold each time. */
const medals: [weeks: number, Finish][] = [
  [4, steel],
  [12, black],
  [26, { color: '#A8642E', metal: 1, rough: 0.3, coat: 0 }],
  [52, { color: '#E0B04A', metal: 1, rough: 0.28, coat: 0 }],
];
const medalOf = (weeks: number) => (medals.find(([from]) => from === weeks) ?? medals[medals.length - 1])[1];

/** Degrees round from the bar's end, and up. */
const SIDE = { azimuth: 46, elevation: 11 };
/** Where the camera ends up once a week's plate is on, facing it more. */
const FACING = 32;
const MEDAL = { azimuth: 14, elevation: 8 };

/** Draws the bar, a milestone's plate or a day's, into an offscreen image on a transparent background. */
export function createBarStills(gl: ExpoWebGLRenderingContext) {
  const offscreen = createOffscreen(gl);
  const bar = createBar();
  return {
    draw(what: BarLoad | { medal: number } | DayPlate, look: BarLook, width: number, height: number) {
      if ('medal' in what) bar.setMedal(what.medal, medalOf(what.medal), look);
      else if ('day' in what) bar.setDay(what, look);
      else bar.setLoad(what, look);
      const { azimuth, elevation } = 'weeks' in what ? SIDE : MEDAL;
      bar.frame(azimuth, elevation, width / height, 0.03);
      return offscreen(bar.scene, bar.camera, width, height);
    },
  };
}

/** The landing, in milliseconds: a wait to see what's missing, the last part sliding in, the camera coming round. */
const WAIT = 700;
const SLIDE = 367;
const ROUND = 800;
const FLASH = 300;
/** How far out along the bar the last part starts. */
const FAR = 0.26;

/**
 * The week being finished, live on a view: the last part of its plate slides in, the plate is whole,
 * and the camera comes round to face it. `weeks` counts the week, which had `parts` workouts.
 */
export function createLanding(
  gl: ExpoWebGLRenderingContext,
  { weeks, parts, look, background, still, onLand }: { weeks: number; parts: number; look: BarLook; background: string; still: boolean; onLand: () => void },
) {
  const width = gl.drawingBufferWidth;
  const height = gl.drawingBufferHeight;
  const renderer = new WebGLRenderer({ canvas: canvasOf(width, height), context: gl as unknown as WebGL2RenderingContext });
  renderer.setViewport(0, 0, width, height);
  const smoothing = createSmoothing(renderer, width, height, 1.5);
  const page = new Color(background);
  // A render target clears to the value as given, with no conversion for the screen.
  renderer.setClearColor(smoothing ? page.clone().convertLinearToSRGB() : page);
  const bar = createBar();
  let disposed = false;
  let start = 0;
  let landed = false;

  function draw(azimuth: number, drop = 0) {
    bar.frame(azimuth, SIDE.elevation, width / height, 0.05);
    bar.camera.position.y += drop;
    if (smoothing) smoothing.render(bar.scene, bar.camera);
    else renderer.render(bar.scene, bar.camera);
    gl.endFrameEXP();
  }

  function land() {
    landed = true;
    bar.setLoad({ weeks, parts: 0, done: 0, paused: false }, look);
    onLand();
  }

  const glowOf = (mesh: Mesh | null) => (mesh?.material as RawShaderMaterial | undefined)?.uniforms.glow;

  function frame(now: number) {
    if (disposed) return;
    start ||= now;
    const t = now - start - WAIT;
    if (t < SLIDE) {
      const slid = Math.max(0, t / SLIDE);
      const part = bar.latest();
      if (part) part.position.x = (part.userData.x as number) + FAR * (1 - slid ** 2.4);
      const glow = glowOf(part);
      if (glow) glow.value = 0.06 + 0.5 * slid * slid;
      draw(SIDE.azimuth);
    } else {
      if (!landed) land();
      const since = t - SLIDE;
      const round = 1 - (1 - Math.min(1, since / ROUND)) ** 3;
      const glow = glowOf(bar.latest());
      if (glow) glow.value = Math.max(0, 0.9 * (1 - since / FLASH)) ** 1.6;
      // The bar gives a little under the weight.
      const drop = 0.006 * Math.exp(-since / 60) * Math.cos(since / 18);
      draw(SIDE.azimuth + (FACING - SIDE.azimuth) * round, drop);
      if (since >= ROUND) return;
    }
    nextFrame(gl, frame);
  }

  function play() {
    start = 0;
    landed = false;
    bar.setLoad({ weeks: weeks - 1, parts, done: parts, paused: false }, look);
    const part = bar.latest();
    if (part) {
      part.userData.x = part.position.x;
      part.position.x += FAR;
    }
    draw(SIDE.azimuth);
    // Waits for the first picture, which takes a slow phone a while, so the slide isn't over before it's seen.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    nextFrame(gl, frame);
  }

  if (still) {
    land();
    draw(FACING);
  } else play();

  return {
    /** Draws it as it ended up, for a view that lost its picture in the background. */
    redraw() {
      if (landed && !disposed) nextFrame(gl, () => !disposed && draw(FACING));
    },
    dispose() {
      disposed = true;
      smoothing?.dispose();
      bar.dispose();
      renderer.dispose();
      freeNow(gl);
    },
  };
}

export type Landing = ReturnType<typeof createLanding>;
