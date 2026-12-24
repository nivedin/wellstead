import type { ExpoWebGLRenderingContext } from 'expo-gl';
import { Color, DoubleSide, GLSL3, Mesh, PerspectiveCamera, RawShaderMaterial, Scene, Vector3, WebGLRenderer, WebGLRenderTarget } from 'three';

import type { GradientColors } from '@/constants/accents';

import { canvasOf, readModel } from './body-scene';

/** The body standing in the dark by one lamp, muscles lit from within: what the big pictures show. */
export type LitLook = { dark: boolean; accent: string; gradient: GradientColors };

/** Which side faces you, and how much of the body is in the picture. */
export type LitView = { back: boolean; whole: boolean };

const rad = Math.PI / 180;
/** Degrees round, a little off square, so the body has depth. The shadows are baked for these: see build-lit-body.mjs. */
const views = { front: 24 * rad, back: 205 * rad };
const PITCH = 2 * rad;
const DISTANCE = 4;
const MUSCLE_IDS = 13;

/** A lamp by degrees round from the camera, to its right, and up. */
type Lamp = { az: number; el: number; color: string; power: number };
const KEY: Lamp = { az: -62, el: 42, color: '#FFF2E6', power: 4 };
const KICK: Lamp = { az: 178, el: 50, color: '#D8E0F0', power: 0.8 };
const FILL: Lamp = { az: 20, el: 10, color: '#8FA0C0', power: 0.11 };
const RIM = { az: 118, el: 24 };

const vertexShader = /* glsl */ `
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform float heats[${MUSCLE_IDS}];
uniform float back;
in vec4 position;
in vec4 normal;
in vec4 color;
out vec3 vWorld;
out vec3 vNormal;
out float vHeat;
out float vShade;
out vec3 vBaked;

void main() {
  vec4 world = modelMatrix * vec4(position.xyz, 1.0);
  vWorld = world.xyz;
  vNormal = normal.xyz;
  vHeat = heats[int(normal.w * 127.0 + 0.5)];
  vShade = mix(color.b, position.w, back);
  vBaked = color.rga;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const fragmentShader = /* glsl */ `
precision highp float;
uniform vec3 cameraPosition;
uniform vec3 keyDir, keyCol, rimDir, rimCol, kickDir, kickCol, fillDir, fillCol, skyCol, groundCol, glowCol;
uniform vec3 clay, muscle, ember, hot, camX, camZ;
uniform vec3 glowPos[2];
uniform float inner, wrap, spec, white, hollow, fade;
in vec3 vWorld;
in vec3 vNormal;
in float vHeat;
in float vShade;
in vec3 vBaked;
out vec4 outColor;

const float ROUGH = 0.6;
const float GLOW = 0.15;

float ggx(float nh, float a) {
  float a2 = a * a;
  float d = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (3.14159 * d * d);
}

/** The room as the sheen sees it: a softbox overhead, a tall strip each side, black between. */
vec3 room(vec3 r) {
  float s = 0.04 + ROUGH * 0.5;
  float top = smoothstep(0.62 - s, 0.62 + s, r.y);
  float key = smoothstep(-s, s, 0.34 - length(r - keyDir) * 0.9);
  float strip = smoothstep(s + 0.05, 0.0, abs(dot(r, kickDir) - 0.86) - 0.05);
  float behind = smoothstep(0.8 - s, 0.98 + s * 0.3, dot(r, rimDir));
  return keyCol * (top * 0.10 + key * 0.55) + kickCol * strip * 0.35 + (rimCol * 0.04 + kickCol * 0.3) * behind
    + skyCol * (0.5 + 0.5 * r.y);
}

vec3 glowAt(vec3 n) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    vec3 d = glowPos[i] - vWorld;
    float r2 = dot(d, d);
    sum += glowCol * max(dot(n, d / sqrt(r2 + 1e-5)) * 0.7 + 0.3, 0.0) / (1.0 + r2 / (GLOW * GLOW) * 4.0)
      * smoothstep(1.0, 0.0, sqrt(r2) / (GLOW * 5.0));
  }
  return sum;
}

void main() {
  if (vBaked.z < 0.5) discard;
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vNormal);
  // Looking into an open muscle: its hollow stays dark.
  float inside = smoothstep(0.12, 0.5, -dot(n, v));
  if (dot(n, v) < 0.0) n = -n;
  float nv = max(dot(n, v), 0.0);
  float under = 1.0 - vBaked.y;
  float occ = mix(vBaked.x, 0.42, under) * mix(1.0, hollow, inside);
  float cavity = pow(occ, 1.9);
  float h = vHeat * mix(1.0, 0.5, under);
  // A muscle that helped is the same colour gone deep, never a greyed one.
  vec3 base = mix(clay, mix(mix(ember, muscle, 0.3), muscle, h * h), min(h * 2.5, 1.0));

  float shade = mix(1.0, vShade, 0.96);
  float nl = dot(n, keyDir);
  float key = max((nl + wrap) / (1.0 + wrap), 0.0);
  key *= key * mix(1.0, shade, smoothstep(-0.1, 0.15, nl));
  vec3 light = keyCol * key;
  light += fillCol * max(dot(n, fillDir) * 0.6 + 0.4, 0.0);
  light += mix(groundCol, skyCol, n.y * 0.5 + 0.5);
  light += rimCol * max(dot(n, rimDir), 0.0) * 0.35 + kickCol * max(dot(n, kickDir), 0.0) * 0.35;
  light += glowAt(n) * (1.0 - h);
  light = mix(light, light / (1.0 + 0.55 * light), h);
  vec3 c = base * light * cavity * (1.0 - 0.45 * h);

  // Lit from within: brightest where the muscle faces you and is thickest, sinking to ember at its edges and seams.
  float core = pow(nv, 2.2) * pow(occ, 2.85);
  float near = min(distance(vWorld, glowPos[0]), distance(vWorld, glowPos[1])) / GLOW;
  float heart = exp(-near * near * 0.9);
  c += mix(ember, hot, core * (0.25 + 0.75 * heart)) * inner * pow(h, 1.5) * (0.1 + 0.9 * core) * (0.25 + 0.75 * heart)
    * (0.55 + 0.45 * min(key * 1.6, 1.0));

  // Satin skin: one highlight from the lamp, and the room in it, stronger at a glance.
  float fresnel = pow(1.0 - nv, 5.0);
  float shine = ggx(max(dot(n, normalize(keyDir + v)), 0.0), ROUGH * ROUGH) * max(nl, 0.0) * shade;
  c += keyCol * shine * spec * cavity * (1.0 - 0.45 * h);
  c += room(reflect(-v, n)) * (0.04 + 0.35 * fresnel) * spec * 2.4 * cavity;

  // Light from behind, caught only where the form turns away.
  float edge = pow(1.0 - nv, 4.2);
  c += rimCol * edge * smoothstep(-0.1, 0.55, dot(n, rimDir)) * occ * (1.0 - 0.5 * h);
  c += kickCol * edge * smoothstep(-0.05, 0.6, dot(n, kickDir)) * occ;

  c = c * (1.0 + c / (white * white)) / (1.0 + c);
  // Cut off below, the body fades away. Its colour goes with its opacity, as the snapshot expects.
  float here = fade > 0.0 ? smoothstep(0.0, 1.0, gl_FragCoord.y / fade) : 1.0;
  outColor = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0) * here;
}`;

/** `hex` at `share` of its brightness as it looks, in linear light, `power` times over. */
function light(hex: string, share = 1, power = 1): Vector3 {
  const c = new Color(hex).convertLinearToSRGB().multiplyScalar(share).convertSRGBToLinear();
  return new Vector3(c.r, c.g, c.b).multiplyScalar(power);
}

/** The share of an upper-body picture, from its foot, over which the body fades away. */
const FADE = 0.2;
/** What's in the picture, in body heights from the floor's middle: the body stands from -0.9 to 0.9. */
const frames = {
  whole: { middle: 0, half: 0.93 },
  /** Head to hip, for work above the waist. */
  upper: { middle: 0.4, half: 0.56 },
};

/**
 * Draws the lit body into an offscreen image, on a transparent background. For a context from
 * `GLView.createContextAsync`, which has no screen to draw to.
 */
export function createLitStills(gl: ExpoWebGLRenderingContext, data: ArrayBuffer) {
  const renderer = new WebGLRenderer({ canvas: canvasOf(1, 1), context: gl as unknown as WebGL2RenderingContext });
  renderer.setClearColor(0x000000, 0);
  const target = new WebGLRenderTarget(1, 1, { generateMipmaps: false });
  const { geometry, scale, center } = readModel(data);

  // Where each muscle's middle is, each side: the light it gives off starts there.
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const middles = Array.from({ length: MUSCLE_IDS }, () => [new Vector3(), new Vector3()]);
  const counts = middles.map(() => [0, 0]);
  for (let i = 0; i < position.count; i++) {
    const id = Math.round(normal.getW(i) * 127);
    const side = position.getX(i) < 0 ? 0 : 1;
    middles[id][side].x += position.getX(i);
    middles[id][side].y += position.getY(i);
    middles[id][side].z += position.getZ(i);
    counts[id][side]++;
  }
  middles.forEach((pair, id) =>
    pair.forEach((middle, side) =>
      middle.multiplyScalar(scale / Math.max(counts[id][side], 1)).add(new Vector3().fromArray(center)),
    ),
  );

  const vector = () => ({ value: new Vector3() });
  const uniforms = {
    heats: { value: new Array<number>(MUSCLE_IDS).fill(0) },
    back: { value: 0 },
    glowPos: { value: [new Vector3(), new Vector3()] },
    inner: { value: 0 },
    wrap: { value: 0 },
    spec: { value: 0 },
    white: { value: 1 },
    hollow: { value: 0 },
    fade: { value: 0 },
    keyDir: vector(),
    keyCol: vector(),
    rimDir: vector(),
    rimCol: vector(),
    kickDir: vector(),
    kickCol: vector(),
    fillDir: vector(),
    fillCol: vector(),
    skyCol: vector(),
    groundCol: vector(),
    glowCol: vector(),
    clay: vector(),
    muscle: vector(),
    ember: vector(),
    hot: vector(),
    camX: vector(),
    camZ: vector(),
  };
  const material = new RawShaderMaterial({ vertexShader, fragmentShader, glslVersion: GLSL3, side: DoubleSide, uniforms });
  const mesh = new Mesh(geometry, material);
  mesh.scale.setScalar(scale);
  mesh.position.fromArray(center);
  mesh.frustumCulled = false;
  const scene = new Scene();
  scene.add(mesh);
  const camera = new PerspectiveCamera(20, 1, 1, 8);

  return {
    /** Draws it and returns the framebuffer holding the image. `heats` is a muscle each, as `bodyMuscles` lists them. */
    draw(look: LitLook, heats: number[], view: LitView, width: number, height: number) {
      const { dark, accent, gradient } = look;
      const u = uniforms;
      u.clay.value = light(dark ? '#323237' : '#84848E');
      u.muscle.value = dark ? light(gradient.left, 0.95) : light(accent);
      // What a helper is on its way to: deep in the dark, pale on a light page.
      u.ember.value = dark ? light(gradient.left, 0.42) : light(accent).lerp(light('#B9B4BC'), 0.72);
      u.hot.value = dark ? light(gradient.right, 1.08) : light(gradient.left);
      u.glowCol.value = light(dark ? gradient.right : accent, 1, dark ? 0.24 : 0.12);
      u.rimCol.value = dark ? light(accent, 1, 4.5) : light('#FFFFFF', 1, 0.7);
      u.keyCol.value = light(dark ? KEY.color : '#FFFAF4', 1, dark ? KEY.power : 2.3);
      u.kickCol.value = light(KICK.color, 1, dark ? KICK.power : 0.5);
      u.fillCol.value = light(dark ? FILL.color : '#F2F2F7', 1, dark ? FILL.power : 0.5);
      u.skyCol.value = light(dark ? '#8A93A6' : '#FFFFFF', 1, dark ? 0.08 : 0.4);
      u.groundCol.value = dark ? light(gradient.left, 0.5, 0.03) : light('#E4E0E4', 1, 0.22);
      u.inner.value = dark ? 2.5 : 0.55;
      u.wrap.value = dark ? 0.12 : 0.35;
      u.spec.value = dark ? 0.16 : 0.22;
      u.white.value = dark ? 1.8 : 2.6;
      u.hollow.value = dark ? 0.2 : 0.72;

      u.heats.value = [0, ...heats];
      u.back.value = view.back ? 1 : 0;
      u.fade.value = view.whole ? 0 : height * FADE;
      const top = heats.indexOf(Math.max(...heats)) + 1;
      const lit = Math.max(...heats) > 0;
      u.glowPos.value = lit ? middles[top] : [new Vector3(0, 99, 0), new Vector3(0, 99, 0)];

      const yaw = view.back ? views.back : views.front;
      const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const towards = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      u.camX.value.copy(right);
      u.camZ.value.copy(towards);
      const aim = (to: Vector3, { az, el }: { az: number; el: number }) =>
        to
          .set(0, Math.sin(el * rad), 0)
          .addScaledVector(right, Math.sin(az * rad) * Math.cos(el * rad))
          .addScaledVector(towards, Math.cos(az * rad) * Math.cos(el * rad))
          .normalize();
      aim(u.keyDir.value, KEY);
      aim(u.rimDir.value, RIM);
      aim(u.kickDir.value, KICK);
      aim(u.fillDir.value, FILL);

      const { middle, half } = view.whole ? frames.whole : frames.upper;
      camera.position.set(0, middle + Math.sin(PITCH) * DISTANCE, 0).addScaledVector(towards, Math.cos(PITCH) * DISTANCE);
      camera.lookAt(0, middle, 0);
      camera.fov = (2 * Math.atan(half / DISTANCE)) / rad;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();

      target.setSize(width, height);
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
      gl.endFrameEXP();
      // three.js keeps the framebuffer it made for the target here.
      return (renderer.properties.get(target) as { __webglFramebuffer: WebGLFramebuffer }).__webglFramebuffer;
    },
  };
}

export type LitStills = ReturnType<typeof createLitStills>;
