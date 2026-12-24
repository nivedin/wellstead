import type { ExpoWebGLRenderingContext } from 'expo-gl';
import { Color, DoubleSide, GLSL3, Group, Mesh, PerspectiveCamera, RawShaderMaterial, Scene, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, type BufferGeometry } from 'three';

import { canvasOf } from '@/components/body/body-scene';
import { STEEL_EVERY } from '@/lib/streak';

import { collarShape, hubShape, partShape, PLATE, plateShape, rodShape } from './bar-shape';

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
  vNormal = mat3(modelMatrix) * normal;
  vOpen = open;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const fragmentShader = /* glsl */ `
precision highp float;
uniform vec3 cameraPosition;
uniform vec3 lampAt[${LAMPS}], lampU[${LAMPS}], lampV[${LAMPS}], lampCol[${LAMPS}];
uniform vec2 lampSize[${LAMPS}];
uniform vec3 base;
uniform float metal, rough, coat, glow;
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
  c *= 0.95;
  c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);
  outColor = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}`;

type Finish = { color: string; metal: number; rough: number; coat: number; glow?: number };
const steel: Finish = { color: '#D6D8DE', metal: 1, rough: 0.3, coat: 0 };
const chrome: Finish = { color: '#D8DAE0', metal: 1, rough: 0.16, coat: 0 };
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
  };
  const shapes = { plate: plateShape(), hub: hubShape(), collar: collarShape(), shaft: rodShape(0.0145, -1.6, -0.02) };
  /** Shapes that depend on the load, let go when it changes. */
  let own: BufferGeometry[] = [];
  /** Where the outermost plate begins, and where the sleeve ends. */
  let outer = 0;
  let end = 0;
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
    for (const mesh of load.children as Mesh[]) (mesh.material as RawShaderMaterial).dispose();
    load.clear();
    own.forEach((shape) => shape.dispose());
    own = [];
    latest = null;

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
      if (isLast) latest = mesh;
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

  /** Looks from `azimuth` round from the bar's end, `elevation` up, both in degrees, as near as keeps the plates and sleeve within `margin` of the edges. */
  function frame(azimuth: number, elevation: number, aspect: number, margin = 0.06) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const from = new Vector3(
      Math.cos(azimuth * rad) * Math.cos(elevation * rad),
      Math.sin(elevation * rad),
      Math.sin(azimuth * rad) * Math.cos(elevation * rad),
    );
    const edge: Vector3[] = [new Vector3(end, 0.025, 0), new Vector3(end, -0.025, 0)];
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

  return { scene, camera, setLoad, frame, latest: () => latest };
}

/** Draws the bar into an offscreen image, on a transparent background. */
export function createBarStills(gl: ExpoWebGLRenderingContext) {
  const renderer = new WebGLRenderer({ canvas: canvasOf(1, 1), context: gl as unknown as WebGL2RenderingContext });
  renderer.setClearColor(0x000000, 0);
  const target = new WebGLRenderTarget(1, 1, { generateMipmaps: false });
  const bar = createBar();
  return {
    draw(load: BarLoad, look: BarLook, azimuth: number, elevation: number, width: number, height: number) {
      bar.setLoad(load, look);
      bar.frame(azimuth, elevation, width / height);
      target.setSize(width, height);
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(bar.scene, bar.camera);
      gl.endFrameEXP();
      // three.js keeps the framebuffer it made for the target here.
      return (renderer.properties.get(target) as { __webglFramebuffer: WebGLFramebuffer }).__webglFramebuffer;
    },
  };
}
