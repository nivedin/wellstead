import type { ExpoWebGLRenderingContext } from 'expo-gl';
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  GLSL3,
  Group,
  Matrix4,
  Mesh,
  RawShaderMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';

import { phase, poseAt, type Clip } from '@/lib/motion/clips';
import { propColors, props, type PropName } from '@/lib/motion/props';
import { BONE_COUNT, clipBounds, createPoser, fixedProps, heldProps } from '@/lib/motion/solver';

import { canvasOf, createBody, createSmoothing, type BodyLook, type BodyTint } from './body-scene';

/** Frames drawn a second at most: enough for a lift, and half the battery of 60. */
const MAX_FPS = 30;
/** How much of the way the camera moves to a new view, per second. */
const GLIDE = 6;
const FOV = 26;
/** Room round the body's reach, as a share of it. */
const MARGIN = 0.96;
/** How far up the picture sits, as a share of its height, to clear the controls along the bottom. */
const RAISE = 0.09;

/** Blender's space, Z up, to the model's, Y up: the clips and the rig are in the first, the body in the second. */
const TO_MODEL = new Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
const FROM_MODEL = TO_MODEL.clone().transpose();

const propVertexShader = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 normalMatrix;
in vec3 position;
in vec3 normal;
out vec3 vNormal;
out vec3 vView;

void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalMatrix * normal;
  vView = -view.xyz;
  gl_Position = projectionMatrix * view;
}`;

const propFragmentShader = /* glsl */ `
precision highp float;
uniform vec3 base;
uniform float lift;
uniform float shine;
in vec3 vNormal;
in vec3 vView;
out vec4 outColor;

void main() {
  vec3 v = normalize(vView);
  vec3 n = normalize(vNormal);
  if (dot(n, v) < 0.0) n = -n;
  vec3 key = normalize(vec3(-0.35, 0.65, 0.68));
  float diffuse = max((dot(n, key) + 0.35) / 1.35, 0.0) * 0.85;
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  float sheen = pow(max(dot(n, normalize(key + v)), 0.0), 40.0);
  vec3 lit = base * (diffuse + 0.3) + vec3(lift) * rim * 0.45 + vec3(shine) * sheen;
  outColor = vec4(pow(lit, vec3(1.0 / 2.2)), 1.0);
}`;

/** One piece of equipment from its shapes, in its own space, which is Blender's. */
function buildProp(name: PropName, materials: Record<string, RawShaderMaterial>) {
  const group = new Group();
  for (const part of props[name]) {
    let geometry: BufferGeometry;
    if (part.kind === 'cylinder') {
      const [radius, length] = part.size;
      geometry = new CylinderGeometry(radius, radius, length, part.sides);
      // Three's cylinders stand along Y; the equipment's lie along X.
      geometry.rotateZ(Math.PI / 2);
    } else {
      geometry = new BoxGeometry(part.size[0], part.size[1], part.size[2]);
    }
    const mesh = new Mesh(geometry, materials[part.material]);
    mesh.position.fromArray(part.at);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  group.matrixAutoUpdate = false;
  return group;
}

/**
 * One exercise's clip on our body, looping one rep, posed live by the solver from the clip's few poses.
 * It draws at most `MAX_FPS` frames a second and only while playing, so a paused clip, or one off
 * screen, costs nothing.
 */
export function createClipScene(gl: ExpoWebGLRenderingContext, bodyData: ArrayBuffer, clip: Clip) {
  const width = gl.drawingBufferWidth;
  const height = gl.drawingBufferHeight;
  const renderer = new WebGLRenderer({ canvas: canvasOf(width, height), context: gl as unknown as WebGL2RenderingContext });
  renderer.setViewport(0, 0, width, height);
  // Half again the size, not twice: a looping clip draws every frame, and 2× is over twice the work.
  const smoothing = createSmoothing(renderer, width, height, 1.5);

  const body = createBody(bodyData, width / height, true);
  const { scene, camera, bones, stored, tints, targets, aim, material } = body;
  camera.fov = FOV;
  camera.near = 0.1;
  camera.far = 20;
  camera.setViewOffset(width, height, 0, height * RAISE, width, height);
  camera.updateProjectionMatrix();

  const materials = Object.fromEntries(
    Object.entries(propColors).map(([name, rgb]) => [
      name,
      new RawShaderMaterial({
        vertexShader: propVertexShader,
        fragmentShader: propFragmentShader,
        glslVersion: GLSL3,
        uniforms: {
          base: { value: new Color(rgb[0], rgb[1], rgb[2]) },
          lift: { value: 0 },
          shine: { value: name === 'steel' ? 0.5 : 0.15 },
        },
      }),
    ]),
  );
  const held = heldProps(clip).map((name) => {
    const prop = buildProp(name, materials);
    scene.add(prop);
    return prop;
  });
  for (const fixed of fixedProps(clip)) {
    const prop = buildProp(fixed.prop, materials);
    prop.matrix.multiplyMatrices(TO_MODEL, fixed.matrix);
    scene.add(prop);
  }

  const poser = createPoser();
  // Each bone's transform is TO_MODEL · posed · (rest⁻¹ · FROM_MODEL · stored); the last part never changes.
  const fromStored = poser.restInverse.map((inverse) => inverse.clone().multiply(FROM_MODEL).multiply(stored));

  // The views, each framing everything the rep reaches.
  const bounds = clipBounds(clip, poser);
  const a = bounds.low.clone().applyMatrix4(TO_MODEL);
  const b = bounds.high.clone().applyMatrix4(TO_MODEL);
  const low = a.clone().min(b);
  const high = a.clone().max(b);
  const centre = low.clone().add(high).multiplyScalar(0.5);
  const reach = high.clone().sub(low).length() / 2;
  const fit = Math.min(FOV, (2 * Math.atan(Math.tan((FOV * Math.PI) / 360) * camera.aspect) * 180) / Math.PI);
  const distance = (reach * MARGIN) / Math.sin((fit * Math.PI) / 360);
  const viewAt = (id: ClipView) => {
    const view = clip.views.find((v) => v.id === id) ?? clip.views[0];
    return centre.clone().add(new Vector3(...view.dir).applyMatrix4(TO_MODEL).normalize().multiplyScalar(distance));
  };
  const eye = viewAt(clip.views[0].id);
  let eyeTo = eye.clone();

  /** Poses the body and its equipment a share `p` of the way through the movement. */
  function pose(p: number) {
    poser.solve(clip, poseAt(clip, p));
    for (let i = 0; i < BONE_COUNT; i++) bones[i].multiplyMatrices(TO_MODEL, poser.posed[i]).multiply(fromStored[i]);
    held.forEach((prop, i) => prop.matrix.multiplyMatrices(TO_MODEL, poser.held[i]));
  }

  let playing = false;
  let speed = 1;
  let time = 0;
  let last = 0;
  let drawnAt = 0;
  let scheduled = false;
  let disposed = false;
  let still: number | null = null;

  function render() {
    camera.position.copy(eye);
    camera.lookAt(centre);
    if (smoothing) smoothing.render(scene, camera);
    else renderer.render(scene, camera);
    gl.endFrameEXP();
  }

  function frame(now: number) {
    scheduled = false;
    if (disposed) return;
    const seconds = Math.min((now - last) / 1000, 0.1);
    last = now;
    let moving = false;
    if (playing && still === null) {
      time += seconds * speed;
      moving = true;
    }
    if (eye.distanceToSquared(eyeTo) > 1e-6) {
      eye.lerp(eyeTo, 1 - Math.exp(-GLIDE * seconds));
      moving = true;
    } else eye.copy(eyeTo);
    tints.forEach((tint, i) => {
      const target = targets[i];
      if (Math.abs(target.r - tint.r) + Math.abs(target.g - tint.g) + Math.abs(target.b - tint.b) < 0.003) tint.copy(target);
      else {
        tint.lerp(target, 1 - Math.exp(-14 * seconds));
        moving = true;
      }
    });
    if (now - drawnAt >= 1000 / MAX_FPS - 2 || !moving) {
      drawnAt = now;
      pose(still ?? phase(clip, time).p);
      render();
    }
    if (moving) draw();
  }

  function draw() {
    if (scheduled || disposed) return;
    scheduled = true;
    if (last === 0) last = performance.now();
    requestAnimationFrame(frame);
  }

  return {
    setLook(look: BodyLook, muscles: BodyTint[], atOnce = false) {
      const backgroundMix = aim(look, muscles);
      if (atOnce) tints.forEach((tint, i) => tint.copy(targets[i]));
      for (const m of Object.values(materials)) m.uniforms.lift.value = look.lift;
      material.uniforms.lift.value = look.lift;
      renderer.setClearColor(smoothing ? backgroundMix : new Color(look.background));
      draw();
    },
    play(on: boolean) {
      playing = on;
      last = performance.now();
      draw();
    },
    setSpeed(value: number) {
      speed = value;
    },
    /** Moves the camera to a view, gliding unless `atOnce`. */
    setView(id: ClipView, atOnce = false) {
      eyeTo = viewAt(id);
      if (atOnce) eye.copy(eyeTo);
      draw();
    },
    /** Holds the start or the far end of the rep; null plays on. */
    hold(at: 'start' | 'end' | null) {
      still = at === null ? null : at === 'start' ? 0 : 1;
      draw();
    },
    draw,
    dispose() {
      disposed = true;
      smoothing?.dispose();
      body.dispose();
      for (const m of Object.values(materials)) m.dispose();
      scene.traverse((o) => {
        if (o instanceof Mesh && o.geometry !== body.geometry) o.geometry.dispose();
      });
      renderer.dispose();
    },
  };
}

export type ClipScene = ReturnType<typeof createClipScene>;
export type ClipView = Clip['views'][number]['id'];
