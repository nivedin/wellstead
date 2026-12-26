import type { ExpoWebGLRenderingContext } from 'expo-gl';
import {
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

import { freeNow, nextFrame } from '@/lib/gl';
import { phase, poseAt, type Clip } from '@/lib/motion/clips';
import { anglesOf, bandShift, clipReach, directionOf, orbitFraming, type Band } from '@/lib/motion/framing';
import { createMechanism, movingMatrix, pulleyAxle } from '@/lib/motion/mechanism';
import { propFinishes, type PropMaterial, type PropMotion, type PropName } from '@/lib/motion/props';
import { BONE_COUNT, createPoser, heldProps } from '@/lib/motion/solver';

import { canvasOf, createBody, createSmoothing, type BodyLook, type BodyTint } from './body-scene';
import { mergeGeometries, partGeometry, propGeometries } from './prop-geometry';

/** Frames drawn a second while only the rep plays: enough for a lift, and half the battery of 60. */
const MAX_FPS = 30;
/** Frames a second while the camera moves, under a finger or gliding to a view, so it never lags. */
const MOVING_FPS = 60;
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

function fixedMesh(geometry: ConstructorParameters<typeof Mesh>[0], material: RawShaderMaterial) {
  const mesh = new Mesh(geometry, material);
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * One piece of equipment, in its own space, which is Blender's: a mesh for each material, so a machine
 * of fifty parts draws in a handful of calls, its moving parts (a stack, an arm) in meshes of their own.
 */
function buildProp(name: PropName, materials: Record<PropMaterial, RawShaderMaterial>) {
  const group = new Group();
  group.matrixAutoUpdate = false;
  const moving: { mesh: Mesh; motion: PropMotion }[] = [];
  for (const { material, moves, geometry } of propGeometries(name)) {
    const mesh = fixedMesh(geometry, materials[material]);
    group.add(mesh);
    if (moves) moving.push({ mesh, motion: moves });
  }
  return { group, moving };
}

/** A pulley's housing round its wheel, its axle along X: the wheel in iron, the cheeks either side. */
function pulleyGeometries() {
  return {
    wheel: mergeGeometries([
      partGeometry({ kind: 'cylinder', size: [0.045, 0.022], sides: 24, at: [0, 0, 0], material: 'iron' }),
      partGeometry({ kind: 'cylinder', size: [0.012, 0.06], sides: 12, at: [0, 0, 0], material: 'steel' }),
    ]),
    cheeks: mergeGeometries(
      [1, -1].map((k) => partGeometry({ kind: 'box', size: [0.008, 0.11, 0.11], round: 0.02, at: [0.02 * k, 0, 0], material: 'frame' })),
    ),
  };
}

const lineX = new Vector3();
const lineY = new Vector3();
const lineZ = new Vector3();

/** A cable or a rope from one point to another: a unit cylinder along Y, stretched and turned to fit. Makes nothing new. */
function placeLine(mesh: Mesh, from: Vector3, to: Vector3, radius: number) {
  const length = lineY.subVectors(to, from).length();
  mesh.visible = length > 1e-4;
  if (!mesh.visible) return;
  lineY.divideScalar(length);
  if (Math.abs(lineY.x) < 0.9) lineX.set(1, 0, 0);
  else lineX.set(0, 1, 0);
  lineZ.crossVectors(lineX, lineY).normalize();
  lineX.crossVectors(lineY, lineZ);
  mesh.matrix.makeBasis(lineX.multiplyScalar(radius), lineY.multiplyScalar(length), lineZ.multiplyScalar(radius));
  mesh.matrix.setPosition((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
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
    (Object.keys(propFinishes.light) as PropMaterial[]).map((name) => [
      name,
      new RawShaderMaterial({
        vertexShader: propVertexShader,
        fragmentShader: propFragmentShader,
        glslVersion: GLSL3,
        uniforms: { base: { value: new Color() }, lift: { value: 0 }, shine: { value: 0 } },
      }),
    ]),
  ) as Record<PropMaterial, RawShaderMaterial>;
  const held = heldProps(clip).map(({ prop: name, at }) => {
    const { group } = buildProp(name, materials);
    scene.add(group);
    return { prop: group, at };
  });
  const feetProp = clip.feetProp && buildProp(clip.feetProp.prop, materials).group;
  if (feetProp) scene.add(feetProp);

  const poser = createPoser();
  const mechanism = createMechanism(clip, poser);
  const pivot = new Vector3(...(clip.arc ?? [0, 0, 0]));
  const fixed = mechanism.fixed.map((f) => {
    const { group, moving } = buildProp(f.prop, materials);
    group.matrix.multiplyMatrices(TO_MODEL, f.matrix);
    scene.add(group);
    // The arm turns about the clip's pivot, which is in the world: in the piece's own space here.
    return { moving, pivot: pivot.clone().applyMatrix4(f.matrix.clone().invert()) };
  });

  // Up to three cables, each with its pulley where it starts: the wheel in its housing, on a stem to
  // the arm above or the column behind. A rope's strands start at its knot, with no pulley.
  const lineGeometry = new CylinderGeometry(1, 1, 1, 10);
  const pulley = pulleyGeometries();
  const pulleys = clip.rope ? 1 : (clip.cables?.length ?? 0) > 0 ? (clip.held === 'barbell' || clip.oneHand ? 1 : 2) : 0;
  const lines = Array.from({ length: clip.cables ? 3 : 0 }, (_, i) => {
    const line = fixedMesh(lineGeometry, materials[i > 0 && clip.rope ? 'pad' : 'steel']);
    line.visible = false;
    scene.add(line);
    return line;
  });
  const housings = Array.from({ length: pulleys }, () => {
    const wheel = fixedMesh(pulley.wheel, materials.iron);
    const cheeks = fixedMesh(pulley.cheeks, materials.frame);
    const stem = fixedMesh(lineGeometry, materials.frame);
    for (const m of [wheel, cheeks, stem]) scene.add(m);
    return { wheel, cheeks, stem, frame: new Matrix4(), from: new Vector3(), anchor: new Vector3() };
  });
  // Each pulley's housing faces its cable's run, settled once for the clip from the middle of the rep,
  // and hangs from what holds it: the arm overhead for a high pulley, else the nearest column.
  if (housings.length > 0) {
    poser.solve(clip, poseAt(clip, 0.5));
    const columns = mechanism.fixed.filter((f) => f.prop === 'cableTower').map((f) => new Vector3(0, 0.03, 0).applyMatrix4(f.matrix));
    housings.forEach((h, i) => {
      const cable = poser.cables[Math.min(i, poser.cables.count - 1)];
      const x = pulleyAxle(cable.from, cable.to);
      const y = new Vector3(0, 0, 1).cross(x);
      if (y.lengthSq() < 1e-6) y.set(0, 1, 0);
      y.normalize();
      h.frame.makeBasis(x, y, new Vector3().crossVectors(x, y));
      h.from.copy(cable.from);
      const column = columns.reduce<Vector3 | null>(
        (best, c) => (!best || Math.hypot(c.x - cable.from.x, c.y - cable.from.y) < Math.hypot(best.x - cable.from.x, best.y - cable.from.y) ? c : best),
        null,
      );
      if (cable.from.z > 2.0 || !column) h.anchor.set(cable.from.x, cable.from.y, cable.from.z + 0.08);
      else h.anchor.set(column.x, column.y, cable.from.z).sub(cable.from).setLength(0.07).add(cable.from);
    });
  }
  const moved = new Matrix4();
  // Scratch for every frame's cables, so drawing makes nothing for the collector to clear.
  const ends = [new Vector3(), new Vector3()];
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
    lines.forEach((line, i) => {
      const cable = poser.cables[i];
      line.visible = i < poser.cables.count;
      if (line.visible) placeLine(line, ends[0].copy(cable.from).applyMatrix4(TO_MODEL), ends[1].copy(cable.to).applyMatrix4(TO_MODEL), cable.r);
    });
    housings.forEach((h, i) => {
      const cable = poser.cables[Math.min(i, poser.cables.count - 1)];
      moved.copy(h.frame).setPosition(cable.from).premultiply(TO_MODEL);
      h.wheel.matrix.copy(moved);
      h.cheeks.matrix.copy(moved);
      placeLine(h.stem, ends[0].copy(cable.from).applyMatrix4(TO_MODEL), ends[1].copy(h.anchor).applyMatrix4(TO_MODEL), 0.012);
    });
    mechanism.update();
    fixed.forEach(({ moving, pivot: at }, n) => {
      for (const { mesh, motion } of moving) movingMatrix(motion, mechanism.lifts[n], mechanism.turns[n], at, mesh.matrix);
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
    let cameraMoving = false;
    if (!dragging && Math.abs(spin) > 0.02) {
      yaw += spin * seconds;
      spin *= Math.exp(-FRICTION * seconds);
      follow();
      moving = cameraMoving = true;
    }
    if (eye.distanceToSquared(eyeTo) > 1e-6 || look.distanceToSquared(lookTo) > 1e-6) {
      eye.lerp(eyeTo, 1 - Math.exp(-GLIDE * seconds));
      look.lerp(lookTo, 1 - Math.exp(-GLIDE * seconds));
      moving = cameraMoving = true;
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
    const fps = dragging || cameraMoving ? MOVING_FPS : MAX_FPS;
    if (now - drawnAt >= 1000 / fps - 2 || !moving) {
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
    nextFrame(gl, frame);
  }

  return {
    setLook(look: BodyLook, muscles: BodyTint[], atOnce = false) {
      const backgroundMix = aimLook(look, muscles);
      if (atOnce) tints.forEach((tint, i) => tint.copy(targets[i]));
      const finishes = propFinishes[new Color(look.background).getHSL({ h: 0, s: 0, l: 0 }).l < 0.5 ? 'dark' : 'light'];
      for (const [name, m] of Object.entries(materials) as [PropMaterial, RawShaderMaterial][]) {
        m.uniforms.lift.value = look.lift;
        m.uniforms.base.value.setRGB(...finishes[name].color);
        m.uniforms.shine.value = finishes[name].shine;
      }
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
    /** Holds the start or the far end of the rep, or a share of the way through it; null plays on. */
    hold(at: 'start' | 'end' | number | null) {
      still = at === null ? null : at === 'start' ? 0 : at === 'end' ? 1 : at;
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
      pulley.wheel.dispose();
      pulley.cheeks.dispose();
      renderer.dispose();
      freeNow(gl);
    },
  };
}

export type ClipScene = ReturnType<typeof createClipScene>;
export type ClipView = Clip['views'][number]['id'];
