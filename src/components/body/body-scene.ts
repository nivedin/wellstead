import type { ExpoWebGLRenderingContext } from 'expo-gl';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  GLSL3,
  Group,
  LinearFilter,
  Matrix4,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  Raycaster,
  RawShaderMaterial,
  Scene,
  Vector2,
  WebGLRenderer,
  WebGLRenderTarget,
  type Texture,
} from 'three';

import { freeNow, nextFrame } from '@/lib/gl';
import { BONE_COUNT } from '@/lib/motion/solver';

const MUSCLE_IDS = 13;
/** The rig's bones, as `assets/body/rig.json` numbers them. */
const BONES = BONE_COUNT;
const FOV = 20;
const HALF_HEIGHT = 0.98;
/** How quickly a flick dies away, per second. */
const FRICTION = 3.2;
/** How much of the way a turn or a colour moves, per second. */
const TURN = 7;
const FADE = 14;
/** How far muscles recede while another is selected. */
const FADED = 0.45;

/** The core under the muscles comes through them here and there, so it's hidden by what's a little way behind it too. */
const seen = /* glsl */ `
vec4 seen(vec4 view, float shown) {
  vec4 at = projectionMatrix * view;
  if (shown > 0.8) return at;
  vec4 behind = projectionMatrix * vec4(view.xyz * (1.0 + 0.022 / length(view.xyz)), 1.0);
  return vec4(at.xy, behind.z / behind.w * at.w, at.w);
}`;

const vertexShader = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 normalMatrix;
uniform vec3 tints[${MUSCLE_IDS}];
in vec3 position;
in vec4 normal;
in vec4 color;
out vec3 vNormal;
out vec3 vView;
out vec3 vTint;
out vec4 vBaked;
${seen}

void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalMatrix * normal.xyz;
  vView = -view.xyz;
  vTint = tints[int(normal.w * 127.0 + 0.5)];
  vBaked = color;
  gl_Position = seen(view, color.a);
}`;

/** The same body moved by a clip's bones: each vertex follows up to four of them, by its weights. */
const skinnedVertexShader = /* glsl */ `
precision highp float;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 tints[${MUSCLE_IDS}];
uniform mat4 bones[${BONES}];
in vec3 position;
in vec4 normal;
in vec4 color;
in vec4 skinIndex;
in vec4 skinWeight;
out vec3 vNormal;
out vec3 vView;
out vec3 vTint;
out vec4 vBaked;
${seen}

void main() {
  mat4 skin = bones[int(skinIndex.x)] * skinWeight.x + bones[int(skinIndex.y)] * skinWeight.y
    + bones[int(skinIndex.z)] * skinWeight.z + bones[int(skinIndex.w)] * skinWeight.w;
  vec4 view = viewMatrix * skin * vec4(position, 1.0);
  vNormal = mat3(viewMatrix) * mat3(skin) * normal.xyz;
  vView = -view.xyz;
  vTint = tints[int(normal.w * 127.0 + 0.5)];
  vBaked = color;
  gl_Position = seen(view, color.a);
}`;

const fragmentShader = /* glsl */ `
precision highp float;
uniform float lift;
in vec3 vNormal;
in vec3 vView;
in vec3 vTint;
in vec4 vBaked;
out vec4 outColor;

void main() {
  vec3 v = normalize(vView);
  vec3 n = normalize(vNormal);
  if (dot(n, v) < 0.0) n = -n;
  vec3 key = normalize(vec3(-0.35, 0.65, 0.68));
  vec3 fill = normalize(vec3(0.7, -0.1, 0.5));

  float wrap = (dot(n, key) + 0.35) / 1.35;
  float diffuse = max(wrap, 0.0) * 0.85 + max(dot(n, fill), 0.0) * 0.2;
  float sky = 0.5 + 0.5 * n.y;
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  float sheen = pow(max(dot(n, normalize(key + v)), 0.0), 28.0);

  // Never quite dark between the muscles: there's light all round here.
  float occlusion = 0.38 + 0.62 * vBaked.r;
  vec3 lit = vTint * (diffuse + 0.22 + 0.2 * sky) * occlusion;
  lit += vec3(lift) * (rim * 0.5 + sheen * 0.12) * occlusion;
  outColor = vec4(pow(lit, vec3(1.0 / 2.2)), 1.0);
}`;

const smoothVertexShader = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vAt;

void main() {
  vAt = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const smoothFragmentShader = /* glsl */ `
precision highp float;
uniform sampler2D image;
in vec2 vAt;
out vec4 outColor;

void main() {
  outColor = texture(image, vAt);
}`;

/** Copies a picture over the whole of what's being drawn to, filtered to its size. */
export function createCopy(image: Texture) {
  const triangle = new BufferGeometry();
  triangle.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const material = new RawShaderMaterial({
    vertexShader: smoothVertexShader,
    fragmentShader: smoothFragmentShader,
    glslVersion: GLSL3,
    depthTest: false,
    depthWrite: false,
    uniforms: { image: { value: image } },
  });
  const screen = new Mesh(triangle, material);
  screen.frustumCulled = false;
  const camera = new OrthographicCamera();
  return {
    render: (renderer: WebGLRenderer) => renderer.render(screen, camera),
    dispose() {
      triangle.dispose();
      material.dispose();
    },
  };
}

/**
 * Android's GLView has no multisampling, so edges would stair-step. This draws at twice the size
 * and filters down. iOS multisamples already.
 */
export function createSmoothing(renderer: WebGLRenderer, width: number, height: number, factor = 2) {
  if (process.env.EXPO_OS !== 'android') return null;
  const target = new WebGLRenderTarget(Math.round(width * factor), Math.round(height * factor), {
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: false,
  });
  const copy = createCopy(target.texture);

  return {
    render(scene: Scene, view: PerspectiveCamera) {
      renderer.setRenderTarget(target);
      renderer.render(scene, view);
      renderer.setRenderTarget(null);
      copy.render(renderer);
    },
    /** Lets go of the picture it draws to first, which is made again for the next one. */
    rest: () => target.dispose(),
    dispose() {
      target.dispose();
      copy.dispose();
    },
  };
}

export type BodyLook = {
  /** The body where it hasn't been trained. */
  clay: string;
  accent: string;
  background: string;
  /** How much light catches the edges, which lifts a dark body off a dark page. */
  lift: number;
};

/** One entry per muscle in `bodyMuscles`: how far towards the accent, and how far faded back. */
export type BodyTint = { heat: number; faded: boolean };

/** Reads what `scripts/body-rig/export.py` and `scripts/build-lit-body.mjs` wrote. */
export function readModel(data: ArrayBuffer) {
  const head = new DataView(data);
  const vertices = head.getUint32(0, true);
  const indices = head.getUint32(4, true);
  const scale = head.getFloat32(8, true);
  const center = [12, 16, 20].map((at) => head.getFloat32(at, true));
  const header = 24;

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Int16Array(data, header, vertices * 4), 4, true));
  geometry.setAttribute('normal', new BufferAttribute(new Int8Array(data, header + vertices * 8, vertices * 4), 4, true));
  geometry.setAttribute('color', new BufferAttribute(new Uint8Array(data, header + vertices * 12, vertices * 4), 4, true));
  geometry.setIndex(new BufferAttribute(new Uint16Array(data, header + vertices * 16, indices), 1));
  const skinAt = header + vertices * 16 + Math.ceil((indices * 2) / 4) * 4;
  if (data.byteLength >= skinAt + vertices * 8) {
    geometry.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(data, skinAt, vertices * 4), 4, false));
    geometry.setAttribute('skinWeight', new BufferAttribute(new Uint8Array(data, skinAt + vertices * 4, vertices * 4), 4, true));
  }
  return { geometry, scale, center };
}

/** Stands in for the canvas three.js expects; expo-gl has none. */
export function canvasOf(width: number, height: number) {
  return {
    width,
    height,
    style: {},
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as HTMLCanvasElement;
}

/**
 * The mesh, its material and a camera framing it, shared by the live body, its stills and the clips.
 * A `skinned` body is moved by `bones`, each taking the model's stored positions to where they are.
 */
export function createBody(data: ArrayBuffer, aspect: number, skinned = false) {
  const { geometry, scale, center } = readModel(data);
  const tints = Array.from({ length: MUSCLE_IDS }, () => new Color());
  const targets = Array.from({ length: MUSCLE_IDS }, () => new Color());
  const bones = Array.from({ length: BONES }, () => new Matrix4());
  const material = new RawShaderMaterial({
    vertexShader: skinned ? skinnedVertexShader : vertexShader,
    fragmentShader,
    glslVersion: GLSL3,
    side: DoubleSide,
    uniforms: { tints: { value: tints }, lift: { value: 0 }, ...(skinned && { bones: { value: bones } }) },
  });
  const mesh = new Mesh(geometry, material);
  if (!skinned) {
    mesh.scale.setScalar(scale);
    mesh.position.fromArray(center);
  }
  mesh.frustumCulled = false;
  /** Takes stored positions to the model's space, for the bones to start from. */
  const stored = new Matrix4().makeScale(scale, scale, scale).setPosition(center[0], center[1], center[2]);

  const turntable = new Group();
  turntable.add(mesh);
  const scene = new Scene();
  scene.add(turntable);

  const camera = new PerspectiveCamera(FOV, aspect, 1, 12);
  camera.position.z = HALF_HEIGHT / Math.tan((FOV * Math.PI) / 360);

  return {
    geometry,
    material,
    mesh,
    bones,
    stored,
    turntable,
    scene,
    camera,
    tints,
    targets,
    /** Sets where each colour is heading, and returns the background mixed as it looks. */
    aim(look: BodyLook, muscles: BodyTint[]) {
      // Mixed as they look, not as light adds up, which would wash a deep accent out to pink.
      const clay = new Color(look.clay).convertLinearToSRGB();
      const accent = new Color(look.accent).convertLinearToSRGB();
      const backgroundMix = new Color(look.background).convertLinearToSRGB();
      targets[0].copy(clay).convertSRGBToLinear();
      muscles.forEach(({ heat, faded }, i) => {
        const target = targets[i + 1].copy(clay).lerp(accent, heat);
        if (faded) target.lerp(backgroundMix, FADED);
        target.convertSRGBToLinear();
      });
      material.uniforms.lift.value = look.lift;
      return backgroundMix;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/** The body, drawn only when something on it moves, so it costs nothing while it's still. */
export function createBodyScene(gl: ExpoWebGLRenderingContext, data: ArrayBuffer) {
  const width = gl.drawingBufferWidth;
  const height = gl.drawingBufferHeight;
  const renderer = new WebGLRenderer({ canvas: canvasOf(width, height), context: gl as unknown as WebGL2RenderingContext });
  renderer.setViewport(0, 0, width, height);
  const smoothing = createSmoothing(renderer, width, height);

  const { geometry, mesh, turntable, scene, camera, tints, targets, aim, dispose } = createBody(data, width / height);
  const raycaster = new Raycaster();
  const ids = geometry.getAttribute('normal').array as Int8Array;

  let yaw = 0;
  let turnTo: number | null = null;
  let spin = 0;
  let dragging = false;
  let scheduled = false;
  let last = 0;
  let disposed = false;
  let listener: ((yaw: number) => void) | null = null;

  function frame(now: number) {
    scheduled = false;
    if (disposed) return;
    const seconds = Math.min((now - last) / 1000, 0.05);
    last = now;
    let moving = false;

    if (turnTo !== null) {
      yaw += (turnTo - yaw) * (1 - Math.exp(-TURN * seconds));
      if (Math.abs(turnTo - yaw) < 0.002) turnTo = null;
      else moving = true;
    } else if (!dragging && Math.abs(spin) > 0.02) {
      yaw += spin * seconds;
      spin *= Math.exp(-FRICTION * seconds);
      moving = true;
    }

    const fade = 1 - Math.exp(-FADE * seconds);
    tints.forEach((tint, i) => {
      const target = targets[i];
      const gap = Math.abs(target.r - tint.r) + Math.abs(target.g - tint.g) + Math.abs(target.b - tint.b);
      if (gap < 0.003) tint.copy(target);
      else {
        tint.lerp(target, fade);
        moving = true;
      }
    });

    turntable.rotation.y = yaw;
    listener?.(yaw);
    if (smoothing) smoothing.render(scene, camera);
    else renderer.render(scene, camera);
    gl.endFrameEXP();
    if (moving) draw();
  }

  function draw() {
    if (scheduled || disposed) return;
    scheduled = true;
    if (last === 0) last = performance.now();
    nextFrame(gl, frame);
  }

  return {
    /** Sets the colours, fading to them unless `at once`. */
    setLook(look: BodyLook, muscles: BodyTint[], atOnce = false) {
      const backgroundMix = aim(look, muscles);
      if (atOnce) tints.forEach((tint, i) => tint.copy(targets[i]));
      // A render target clears to the value as given, with no conversion for the screen.
      renderer.setClearColor(smoothing ? backgroundMix : new Color(look.background));
      draw();
    },

    drag(radians: number) {
      dragging = true;
      turnTo = null;
      yaw += radians;
      draw();
    },

    release(radiansPerSecond: number) {
      dragging = false;
      spin = radiansPerSecond;
      draw();
    },

    /** Turns the short way round to `radians`. */
    turnTo(radians: number) {
      const full = Math.PI * 2;
      spin = 0;
      turnTo = yaw + ((((radians - yaw + Math.PI) % full) + full) % full) - Math.PI;
      draw();
    },

    yaw: () => yaw,

    /** Told the turn each time the body is drawn. */
    listen(to: ((yaw: number) => void) | null) {
      listener = to;
    },

    turnNow(radians: number) {
      spin = 0;
      turnTo = null;
      yaw = radians;
      draw();
    },

    /** The muscle id at a point, each from 0 to 1 across the view. 0 is nothing or not a muscle. */
    pick(x: number, y: number) {
      turntable.updateMatrixWorld();
      raycaster.setFromCamera(new Vector2(x * 2 - 1, 1 - y * 2), camera);
      const hit = raycaster.intersectObject(mesh)[0];
      return hit?.face ? ids[hit.face.a * 4 + 3] : 0;
    },

    draw,

    dispose() {
      disposed = true;
      smoothing?.dispose();
      dispose();
      renderer.dispose();
      freeNow(gl);
    },
  };
}

export type BodyScene = ReturnType<typeof createBodyScene>;

/**
 * Draws the body into an offscreen image, on a transparent background, for `GLView.takeSnapshotAsync`
 * to save. For a context from `GLView.createContextAsync`, which has no screen to draw to.
 */
export function createBodyStills(gl: ExpoWebGLRenderingContext, data: ArrayBuffer) {
  const renderer = new WebGLRenderer({ canvas: canvasOf(1, 1), context: gl as unknown as WebGL2RenderingContext });
  const target = new WebGLRenderTarget(1, 1, { generateMipmaps: false });
  const { turntable, scene, camera, tints, targets, aim } = createBody(data, 1);
  renderer.setClearColor(0x000000, 0);

  return {
    /** Draws it and returns the framebuffer holding the image. */
    draw(look: BodyLook, muscles: BodyTint[], yaw: number, width: number, height: number) {
      aim(look, muscles);
      tints.forEach((tint, i) => tint.copy(targets[i]));
      turntable.rotation.y = yaw;
      target.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
      gl.endFrameEXP();
      // three.js keeps the framebuffer it made for the target here.
      return (renderer.properties.get(target) as { __webglFramebuffer: WebGLFramebuffer }).__webglFramebuffer;
    },
  };
}

export type BodyStills = ReturnType<typeof createBodyStills>;
