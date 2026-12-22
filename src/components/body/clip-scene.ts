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
import { anglesOf, bandShift, clipReach, directionOf, orbitFraming, type Band } from '@/lib/motion/framing';
import { propColors, props, type PropName } from '@/lib/motion/props';
import { BONE_COUNT, createPoser, fixedProps, heldProps, partMatrix } from '@/lib/motion/solver';

import { canvasOf, createBody, createSmoothing, type BodyLook, type BodyTint } from './body-scene';

/** Frames drawn a second at most: enough for a lift, and half the battery of 60. */
const MAX_FPS = 30;
/** How much of the way the camera moves to a new view, per second. */
const GLIDE = 6;
/** How quickly a flick's turn dies away, per second. */
const FRICTION = 3.2;
const FOV = 26;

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
    mesh.matrixAutoUpdate = false;
    partMatrix(part, mesh.matrix);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  group.matrixAutoUpdate = false;
  return group;
}

/** A cable or a rope from one point to another: a unit cylinder along Y, stretched and turned to fit. */
function placeLine(mesh: Mesh, from: Vector3, to: Vector3, radius: number) {
  const along = new Vector3().subVectors(to, from);
  const length = along.length();
  mesh.visible = length > 1e-4;
  if (!mesh.visible) return;
  const y = along.divideScalar(length);
  const x = Math.abs(y.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const z = new Vector3().crossVectors(x, y).normalize();
  x.crossVectors(y, z);
  mesh.matrix.makeBasis(x.multiplyScalar(radius), y.multiplyScalar(length), z.multiplyScalar(radius));
  mesh.matrix.setPosition(from.clone().add(to).multiplyScalar(0.5));
}

/**
 * One exercise's clip on our body, looping one rep, posed live by the solver from the clip's few poses.
 * It draws at most `MAX_FPS` frames a second and only while playing, so a paused clip, or one off
 * screen, costs nothing.
 */
export function createClipScene(gl: ExpoWebGLRenderingContext, bodyData: ArrayBuffer, clip: Clip, band: Band) {
  const width = gl.drawingBufferWidth;
  const height = gl.drawingBufferHeight;
  const renderer = new WebGLRenderer({ canvas: canvasOf(width, height), context: gl as unknown as WebGL2RenderingContext });
  renderer.setViewport(0, 0, width, height);
  // Half again the size, not twice: a looping clip draws every frame, and 2× is over twice the work.
  const smoothing = createSmoothing(renderer, width, height, 1.5);

  const body = createBody(bodyData, width / height, true);
  const { scene, camera, bones, stored, tints, targets, aim: aimLook, material } = body;
  camera.fov = FOV;
  camera.near = 0.1;
  camera.far = 20;
  // The picture sits in the band the controls and edges leave clear.
  camera.setViewOffset(width, height, 0, height * bandShift(band), width, height);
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
  const held = heldProps(clip).map(({ prop: name, at }) => {
    const prop = buildProp(name, materials);
    scene.add(prop);
    return { prop, at };
  });
  const feetProp = clip.feetProp && buildProp(clip.feetProp.prop, materials);
  if (feetProp) scene.add(feetProp);
  // Up to three cables, each with its pulley's wheel where it starts.
  const lineGeometry = new CylinderGeometry(1, 1, 1, 10);
  const wheelGeometry = new CylinderGeometry(0.06, 0.06, 0.035, 24).rotateZ(Math.PI / 2);
  const lines = Array.from({ length: clip.cables ? 3 : 0 }, (_, i) => {
    const line = new Mesh(lineGeometry, materials[i > 0 && clip.rope ? 'pad' : 'steel']);
    const wheel = new Mesh(wheelGeometry, materials.steel);
    for (const m of [line, wheel]) {
      m.matrixAutoUpdate = false;
      m.frustumCulled = false;
      m.visible = false;
      scene.add(m);
    }
    return { line, wheel };
  });
  for (const fixed of fixedProps(clip)) {
    const prop = buildProp(fixed.prop, materials);
    prop.matrix.multiplyMatrices(TO_MODEL, fixed.matrix);
    scene.add(prop);
  }

  const poser = createPoser();
  // Each bone's transform is TO_MODEL · posed · (rest⁻¹ · FROM_MODEL · stored); the last part never changes.
  const fromStored = poser.restInverse.map((inverse) => inverse.clone().multiply(FROM_MODEL).multiply(stored));

  // Each view is a camera height and a turn; a finger turns the camera round at that height. Every turn
  // frames everything the rep reaches, the equipment included, inside the band.
  const reach = clipReach(clip, poser).map((b) => ({ at: b.at.applyMatrix4(TO_MODEL), r: b.r }));
  const presets = new Map(
    clip.views.map((view) => {
      const { yaw, pitch } = anglesOf(new Vector3(...view.dir).applyMatrix4(TO_MODEL));
      return [view.id, { yaw, orbit: orbitFraming(reach, yaw, pitch, FOV, width / height, band) }];
    }),
  );
  const presetOf = (id: ClipView) => presets.get(id) ?? presets.get(clip.views[0].id)!;
  let orbit = presetOf(clip.views[0].id).orbit;
  let yaw = presetOf(clip.views[0].id).yaw;
  let spin = 0;
  let dragging = false;
  const framed = { target: new Vector3(), distance: 0 };
  const way = new Vector3();
  /** Where the camera sits, and what it looks at, for the current turn. */
  function aim(eyeOut: Vector3, lookOut: Vector3) {
    orbit.at(yaw, framed);
    lookOut.copy(framed.target);
    eyeOut.copy(framed.target).addScaledVector(directionOf(yaw, orbit.pitch, way), framed.distance);
  }
  const eye = new Vector3();
  const look = new Vector3();
  aim(eye, look);
  const eyeTo = eye.clone();
  const lookTo = look.clone();
  /** Follows the turn at once, as under a finger. */
  function follow() {
    aim(eyeTo, lookTo);
    eye.copy(eyeTo);
    look.copy(lookTo);
  }

  /** Poses the body and its equipment a share `p` of the way through the movement. */
  function pose(p: number) {
    poser.solve(clip, poseAt(clip, p));
    for (let i = 0; i < BONE_COUNT; i++) bones[i].multiplyMatrices(TO_MODEL, poser.posed[i]).multiply(fromStored[i]);
    for (const { prop, at } of held) prop.matrix.multiplyMatrices(TO_MODEL, poser.held[at]);
    if (feetProp) feetProp.matrix.multiplyMatrices(TO_MODEL, poser.feet);
    lines.forEach(({ line, wheel }, i) => {
      const cable = poser.cables[i];
      const shown = i < poser.cables.count;
      line.visible = shown;
      // A pulley's wheel only where a cable leaves one, not where a rope leaves the knot.
      wheel.visible = shown && !(clip.rope && i > 0);
      if (!shown) return;
      placeLine(line, cable.from.clone().applyMatrix4(TO_MODEL), cable.to.clone().applyMatrix4(TO_MODEL), cable.r);
      wheel.matrix.makeTranslation(cable.from.x, cable.from.y, cable.from.z).premultiply(TO_MODEL);
    });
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
    camera.lookAt(look);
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
    if (!dragging && Math.abs(spin) > 0.02) {
      yaw += spin * seconds;
      spin *= Math.exp(-FRICTION * seconds);
      follow();
      moving = true;
    }
    if (eye.distanceToSquared(eyeTo) > 1e-6 || look.distanceToSquared(lookTo) > 1e-6) {
      eye.lerp(eyeTo, 1 - Math.exp(-GLIDE * seconds));
      look.lerp(lookTo, 1 - Math.exp(-GLIDE * seconds));
      moving = true;
    } else {
      eye.copy(eyeTo);
      look.copy(lookTo);
    }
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
      const backgroundMix = aimLook(look, muscles);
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
      const preset = presetOf(id);
      spin = 0;
      orbit = preset.orbit;
      yaw = preset.yaw;
      aim(eyeTo, lookTo);
      if (atOnce) {
        eye.copy(eyeTo);
        look.copy(lookTo);
      }
      draw();
    },
    /** Turns the lift under a finger, by `radians`: to the right is positive. */
    drag(radians: number) {
      dragging = true;
      spin = 0;
      yaw -= radians;
      follow();
      draw();
    },
    /** Lets go, the lift turning on at this many radians a second and slowing. */
    release(radiansPerSecond: number) {
      dragging = false;
      spin = -radiansPerSecond;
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
      lineGeometry.dispose();
      wheelGeometry.dispose();
      renderer.dispose();
    },
  };
}

export type ClipScene = ReturnType<typeof createClipScene>;
export type ClipView = Clip['views'][number]['id'];
