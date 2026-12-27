import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  GLSL3,
  Mesh,
  PerspectiveCamera,
  RawShaderMaterial,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';

import { canvasOf, createSmoothing } from '@/components/body/body-scene';
import { clearStills } from '@/components/body/stills';
import { freeNow, isThere, nextFrame } from '@/lib/gl';
import { isInFront } from '@/lib/in-front';
import {
  awayIn,
  FOURS,
  FRONT,
  muscleAt,
  NUMBERS,
  PART,
  PROFILE,
  readTurntable,
  RIMS,
  rowsAt,
  SKY,
  SUNK,
  TOP,
  TURNED,
  WATT,
  withoutDisc,
  type Framing,
  type View,
} from '@/lib/tabs/turntable';

/** The page's theme, and the rows of the matrix that turns the pictures' burgundy to the accent. */
export type TurntableLook = { dark: boolean; tint: { red: number[]; green: number[]; blue: number[] } };

/** How quickly a flick dies away, and how much of the way a turn or a muscle's light goes, per second. */
const FRICTION = 3.2;
const TURN = 7;
const FADE = 11;
/** The same for the camera, which goes with the body's turn and comes to rest after it. */
const GLIDE = 5.6;
/** The body's first turn, in seconds. */
const ARRIVES = 1.1;
/** Android has no smoothing of its own: it's drawn this much larger and brought down. */
const FINER = 1.6;
/** A phone that takes longer than this for a frame, in ms, draws it plainly while it moves. */
const SLOW = 26;

/** A muscle that helps, and one at work, have this much light. */
const HELPS = 0.4;
/** Rough, how strongly it reflects head on, its lacquer, and what's left of the light between the muscles: at rest, then at work. */
const NIGHT = {
  colours: ['#2C2C31', '#6E2036', '#A81540', '#17171A', '#E2E2E3'],
  skin: [0.52, 0.028, 0, 0.3, 0.42, 0.032, 0.12, 0.3],
};
const DAY = {
  colours: ['#B9BAC2', '#D9849A', '#C8234F', '#D3D4DA', '#26262A'],
  skin: [0.6, 0.024, 0, 0.42, 0.42, 0.032, 0.12, 0.42],
};
const WARM = '#FFF1F3';

const vertexShader = /* glsl */ `
precision highp float;
uniform mat4 viewMatrix, projectionMatrix;
uniform vec4 turned;
uniform vec4 rows[${5 * FOURS}];
uniform float glow[13];
in vec4 position;
in vec4 normal;
${Array.from({ length: FOURS }, (_, i) => `in vec4 waves${i};`).join('\n')}
out vec3 vAt;
out vec3 vNormal;
out vec4 vLamps;
out vec2 vDay;
out vec2 vDown;
flat out int vPart;
out float vGlow;

vec3 turn(vec3 p) {
  return vec3(p.x * turned.x - p.y * turned.y, p.x * turned.y + p.y * turned.x, p.z);
}
float falls(int row) {
  int k = row * ${FOURS};
  return max(${Array.from({ length: FOURS }, (_, i) => `dot(rows[k + ${i}], waves${i})`).join(' + ')}, 0.0);
}
void main() {
  vAt = turn(position.xyz * turned.z);
  vNormal = turn(normal.xyz);
  vPart = int(normal.w * 127.0 + 0.5);
  vGlow = vPart < 13 ? glow[vPart] : 0.0;
  if (turned.w > 0.5) {
    vLamps = vec4(0.0);
    vDay = vec2(falls(4), position.w);
  } else {
    vLamps = vec4(falls(0), falls(1), falls(2), falls(3));
    vDay = vec2(0.0, position.w);
  }
  vec4 view = viewMatrix * vec4(vAt, 1.0);
  gl_Position = projectionMatrix * view;
  vDown = gl_Position.yw;
  if (vPart == ${PART.core}) {
    // What's under the muscles comes through them here and there, so it's hidden by what's a little way behind it too.
    vec4 behind = projectionMatrix * vec4(view.xyz * (1.0 + ${SUNK} / length(view.xyz)), 1.0);
    gl_Position.z = behind.z / behind.w * gl_Position.w;
  }
}`;

const fragmentShader = /* glsl */ `
precision highp float;
uniform vec3 cameraPosition;
uniform vec4 turned;
uniform vec3 colours[5];
uniform vec4 skin[2];
uniform vec3 lamps[4];
uniform vec3 aims[4];
uniform vec4 powers[4];
uniform vec2 spreads[4];
uniform vec3 red, green, blue;
uniform vec4 fades;
uniform vec3 hips;
in vec3 vAt;
in vec3 vNormal;
in vec4 vLamps;
in vec2 vDay;
in vec2 vDown;
flat in int vPart;
in float vGlow;
out vec4 outColor;
const float PI = 3.14159265;

float ggx(float nh, float nl, float nv, float a) {
  float a2 = a * a;
  float d = nh * nh * (a2 - 1.0) + 1.0;
  float gv = nl * sqrt(nv * nv * (1.0 - a2) + a2);
  float gl = nv * sqrt(nl * nl * (1.0 - a2) + a2);
  return a2 / (PI * d * d) * 0.5 / max(gv + gl, 1e-5);
}
/** A soft box's light is gathered ahead of it, and narrows to the sides. */
float narrows(int k, float faces) {
  return max((spreads[k].x - sqrt(max(1.0 - faces * faces, 0.0)) / faces) * spreads[k].y, 0.0);
}
/** What a point of a lamp would shine off here with nothing in its way. */
vec3 shine(vec3 lamp, int k, vec3 n, vec3 v, float nv, float a, vec3 mirror, float lacquer) {
  vec3 to = lamp - vAt;
  float d2 = dot(to, to);
  vec3 l = to / sqrt(d2);
  float nl = dot(n, l);
  float faces = -dot(l, aims[k]);
  if (nl <= 0.0 || faces <= 0.0) return vec3(0.0);
  float reach = narrows(k, faces);
  vec3 h = normalize(l + v);
  float nh = max(dot(n, h), 0.0);
  float edge = pow(1.0 - max(dot(h, v), 0.0), 5.0);
  vec3 f = (mirror + (1.0 - mirror) * edge) * ggx(nh, nl, nv, a);
  if (lacquer > 0.0) f += lacquer * (0.04 + 0.96 * edge) * ggx(nh, nl, nv, 0.09);
  return f * reach * faces / d2 * nl;
}
/** How much of a lamp gets here, from what of it falls here. */
float reached(vec3 lamp, int k, vec3 n, float fall) {
  vec3 to = lamp - vAt;
  float d2 = dot(to, to);
  vec3 l = to / sqrt(d2);
  float faces = max(-dot(l, aims[k]), 0.01);
  return clamp(fall / max(powers[k].w * narrows(k, faces) * faces / d2 * max(dot(n, l), 0.12), 1e-4), 0.0, 1.0);
}
// Khronos PBR Neutral, as the pictures have.
vec3 neutral(vec3 c) {
  const float start = 0.8 - 0.04;
  float x = min(c.r, min(c.g, c.b));
  c -= x < 0.08 ? x - 6.25 * x * x : 0.04;
  float peak = max(c.r, max(c.g, c.b));
  if (peak < start) return c;
  float d = 1.0 - start;
  float to = 1.0 - d * d / (peak + d - start);
  c *= to / peak;
  return mix(c, vec3(to), 1.0 - 1.0 / (0.15 * (peak - to) + 1.0));
}
float between(float at, float from, float to) {
  return clamp((at - from) / (to - from), 0.0, 1.0);
}
/** How much shows this far down the view, where it goes into the page: 1 is all of it. */
float shows() {
  float down = 0.5 - 0.5 * vDown.x / vDown.y;
  return between(down, fades.x, fades.y) * between(down, fades.w, fades.z) * mix(1.0, between(down, hips.x, hips.y), hips.z);
}
void main() {
  float shown = shows();
  if (shown <= 0.0) discard;
  vec3 v = normalize(cameraPosition - vAt);
  vec3 n = normalize(vNormal);
  float nv = dot(n, v);
  if (nv < 0.03) {
    n = normalize(n + v * (0.03 - nv));
    nv = 0.03;
  }
  bool day = turned.w > 0.5;
  // Rough, how much it reflects, its lacquer, and what's left of the light under the muscles.
  vec4 look = mix(skin[0], skin[1], vGlow);
  vec3 base = vGlow < ${HELPS} ? mix(colours[0], colours[1], vGlow / ${HELPS}) : mix(colours[1], colours[2], (vGlow - ${HELPS}) / ${(1 - HELPS).toFixed(2)});
  vec3 mirror = vec3(look.y);
  float rough = look.x;
  float metal = 0.0;
  float lacquer = look.z;
  if (vPart == ${PART.core}) base = colours[0] * look.w;
  if (vPart == ${PART.disc}) {
    base = colours[3];
    metal = 0.7;
    rough = 0.3;
    lacquer = 0.5;
    mirror = mix(vec3(0.04), base, metal);
  }
  if (vPart == ${PART.tick}) {
    base = colours[4] * (day ? 1.0 : 2.6);
    rough = 0.55;
    lacquer = 0.0;
  }
  float a = rough * rough;
  vec3 matte = base * (1.0 - metal) / PI;
  vec3 sum = vec3(0.0);
  if (day) {
    // The sky all round, in it and on it; and what the rest of the body throws back where little of the sky is seen.
    float open = vDay.y;
    vec3 f = mirror + (max(vec3(1.0 - rough), mirror) - mirror) * pow(1.0 - nv, 5.0);
    sum = matte * vDay.x + ${SKY} * (f * open * open + matte * PI * base * 0.7 * (1.0 - open));
  } else {
    for (int k = 0; k < 4; k++) {
      float fall = vLamps[k];
      if (fall <= 0.0) continue;
      vec3 light = matte * fall * (1.0 - mirror) * powers[k].rgb / powers[k].w;
      float got = reached(lamps[k], k, n, fall);
      if (k < 2) light += shine(lamps[k], k, n, v, nv, a, mirror, lacquer) * powers[k].rgb * got;
      else {
        // Tall and narrow: what shines off it is a streak.
        vec3 streak = vec3(0.0);
        for (int i = -1; i < 2; i++) streak += shine(lamps[k] + vec3(0.0, 0.0, float(i) * 0.62), k, n, v, nv, a, mirror, lacquer);
        light += streak / 3.0 * powers[k].rgb * got;
      }
      sum += light;
    }
  }
  vec3 c = max(neutral(sum * (day ? 1.0 : 1.42)), 0.0);
  c = mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  // The pictures' burgundy, turned to the accent.
  float leans = clamp((c.r - max(c.g, c.b)) / max(c.r, 0.001) * 20.0, 0.0, 1.0);
  c = mix(c, vec3(dot(red, c), dot(green, c), dot(blue, c)), leans);
  outColor = vec4(clamp(c, 0.0, 1.0), 1.0) * shown;
}`;

const linear = (hex: string) => new Vector3(...new Color(hex).toArray());

/** The body on its turntable, seen through `view`. It's drawn only when something moves, so it costs nothing while it's still. */
export function createTurntable(gl: ExpoWebGLRenderingContext, data: ArrayBuffer, view: View = PROFILE) {
  const [width, height] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
  const renderer = new WebGLRenderer({ canvas: canvasOf(width, height), context: gl as unknown as WebGL2RenderingContext, alpha: true, premultipliedAlpha: true });
  renderer.setViewport(0, 0, width, height);
  renderer.setClearColor(0x000000, 0);
  const smoothing = createSmoothing(renderer, width, height, FINER);

  const model = readTurntable(data);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(model.position, 4, true));
  geometry.setAttribute('normal', new BufferAttribute(model.normal, 4, true));
  model.waves.forEach((four, i) => geometry.setAttribute(`waves${i}`, new BufferAttribute(four, 4, true)));
  geometry.setIndex(new BufferAttribute(model.index, 1));
  const { fades } = view;
  if (fades) geometry.setDrawRange(0, withoutDisc(model));

  const rows = new Float32Array(5 * FOURS * 4);
  const glow = new Float32Array(13);
  // As shares of the view's height. A view without them shows all there is.
  const hips = fades ? [fades.hips[0] / view.height, fades.hips[1] / view.height, 0] : [0, 1, 0];
  const uniforms = {
    turned: { value: [1, 0, model.scale, 0] },
    rows: { value: rows },
    glow: { value: glow },
    colours: { value: NIGHT.colours.map(linear) },
    skin: { value: NIGHT.skin },
    lamps: { value: [new Vector3(), new Vector3(), new Vector3(), new Vector3()] },
    aims: { value: [new Vector3(), new Vector3(), new Vector3(), new Vector3()] },
    powers: { value: new Array<number>(16).fill(0) },
    spreads: { value: new Array<number>(8).fill(1) },
    red: { value: [1, 0, 0] },
    green: { value: [0, 1, 0] },
    blue: { value: [0, 0, 1] },
    fades: { value: fades ? [0, fades.head / view.height, fades.foot / view.height, 1] : [-2, -1, 2, 3] },
    hips: { value: hips },
  };
  const material = new RawShaderMaterial({ vertexShader, fragmentShader, glslVersion: GLSL3, side: DoubleSide, uniforms });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new Scene();
  scene.add(mesh);

  // It may be drawn at another size than the view's own, never in another shape.
  const camera = new PerspectiveCamera((Math.atan(view.middle / (view.metre * awayIn(view))) * 360) / Math.PI, 1, 1, 12);
  camera.up.set(0, 0, 1);
  camera.setViewOffset(view.width, view.middle * 2, 0, 0, view.width, view.height);
  /** Where the camera is, and where it's going: how far up, how much closer, and how much of that is from the hips down. */
  const framed = [0, 1, 0];
  const framing = [0, 1, 0];
  function stand() {
    const [up, closer, cut] = framed;
    const [eye, look] = [view.eye, view.look];
    camera.position.set(eye[0], eye[1], eye[2] + up);
    camera.lookAt(look[0], look[1], look[2] + up);
    camera.zoom = closer;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    hips[2] = cut;
  }
  stand();

  // The night's lamps. By day the light that falls on each point says it all.
  [TOP, FRONT, ...RIMS].forEach(({ at, aim, spread, power }, k) => {
    uniforms.lamps.value[k].set(...at);
    uniforms.aims.value[k].set(...aim).sub(uniforms.lamps.value[k]).normalize();
    const half = (spread * Math.PI) / 360;
    const colour = linear(k < 2 ? '#FFFFFF' : WARM).multiplyScalar(power * WATT);
    uniforms.powers.value.splice(k * 4, 4, colour.x, colour.y, colour.z, power * WATT);
    uniforms.spreads.value.splice(k * 2, 2, Math.tan(half), 1 / (Math.tan(half) - half));
  });

  let dark: boolean | null = null;
  let yaw = 0;
  let turnTo: number | null = null;
  let arriving: { from: number; done: number } | null = null;
  let spin = 0;
  let dragging = false;
  let scheduled = false;
  let last = 0;
  let resting = false;
  let disposed = false;
  let listener: ((yaw: number, moving: boolean) => void) | null = null;
  const heading = new Float32Array(13);
  /** Frames drawn one after another, and how long they've been taking. */
  let run = 0;
  let pace = 0;
  let slow = false;

  /** Draws it, and unless `unseen` puts that on the screen. */
  function render(plainly = false, unseen = false) {
    const turn = yaw + TURNED;
    uniforms.turned.value[0] = Math.cos(turn);
    uniforms.turned.value[1] = Math.sin(turn);
    rowsAt(turn).forEach((row, r) => {
      for (let i = 0; i < NUMBERS; i++) rows[r * FOURS * 4 + i] = row[i] * model.most[i];
    });
    if (smoothing && !plainly) smoothing.render(scene, camera);
    else renderer.render(scene, camera);
    if (!unseen) gl.endFrameEXP();
  }

  function frame() {
    scheduled = false;
    // The view draws it again once the app is back in front.
    if (disposed || resting || !isInFront()) return;
    // Waits for the frame before to be drawn. On a slow phone they'd queue up otherwise, and it would trail the finger.
    if (!isThere(gl)) return;
    const now = performance.now();
    const gap = now - last;
    const seconds = Math.min(Math.max(gap, 0) / 1000, 0.05);
    last = now;
    let moving = false;

    if (arriving) {
      // By how long each frame took, so a slow first one doesn't skip it.
      arriving.done = Math.min(1, arriving.done + seconds / ARRIVES);
      yaw = arriving.from * (1 - arriving.done) ** 4;
      if (arriving.done < 1) moving = true;
      else arriving = null;
    } else if (turnTo !== null) {
      yaw += (turnTo - yaw) * (1 - Math.exp(-TURN * seconds));
      if (Math.abs(turnTo - yaw) < 0.002) turnTo = null;
      else moving = true;
    } else if (!dragging && Math.abs(spin) > 0.02) {
      yaw += spin * seconds;
      spin *= Math.exp(-FRICTION * seconds);
      moving = true;
    }
    const fade = 1 - Math.exp(-FADE * seconds);
    for (let i = 1; i < 13; i++) {
      if (Math.abs(heading[i] - glow[i]) < 0.004) glow[i] = heading[i];
      else {
        glow[i] += (heading[i] - glow[i]) * fade;
        moving = true;
      }
    }

    if (framed.some((at, i) => at !== framing[i])) {
      const near = 1 - Math.exp(-GLIDE * seconds);
      framed.forEach((at, i) => (framed[i] = at + (framing[i] - at) * near));
      if (framed.every((at, i) => Math.abs(framing[i] - at) < 0.001)) framed.splice(0, 3, ...framing);
      else moving = true;
      stand();
    }

    // The first few take longer on any phone.
    run = moving || dragging ? run + 1 : 0;
    if (run > 6) pace = run === 7 ? gap : pace + (gap - pace) * 0.15;
    if (run > 16 && pace > SLOW) slow = true;

    listener?.(yaw, moving || dragging);
    render(slow && (moving || dragging));
    if (moving) schedule();
  }

  function schedule() {
    if (scheduled || resting || disposed) return;
    scheduled = true;
    nextFrame(gl, frame);
  }
  function draw() {
    if (!scheduled) last = performance.now();
    schedule();
  }

  return {
    /** How lit each muscle is, as `bodyMuscles` lists them, fading to it unless `atOnce`. */
    setLook(look: TurntableLook, muscles: number[], atOnce = false) {
      if (look.dark !== dark) {
        dark = look.dark;
        const { colours, skin } = dark ? NIGHT : DAY;
        uniforms.colours.value = colours.map(linear);
        uniforms.skin.value = skin;
        uniforms.turned.value[3] = dark ? 0 : 1;
      }
      uniforms.red.value = look.tint.red;
      uniforms.green.value = look.tint.green;
      uniforms.blue.value = look.tint.blue;
      muscles.forEach((share, i) => (heading[i + 1] = share));
      if (atOnce) glow.set(heading);
      draw();
    },
    arrive(from: number) {
      arriving = { from, done: 0 };
      yaw = from;
      draw();
    },
    drag(radians: number) {
      dragging = true;
      turnTo = arriving = null;
      yaw += radians;
      draw();
    },
    release(radiansPerSecond: number) {
      dragging = false;
      spin = radiansPerSecond;
      draw();
    },
    turnTo(radians: number) {
      const full = Math.PI * 2;
      spin = 0;
      arriving = null;
      turnTo = yaw + ((((radians - yaw + Math.PI) % full) + full) % full) - Math.PI;
      draw();
    },
    turnNow(radians: number) {
      spin = 0;
      turnTo = arriving = null;
      yaw = radians;
      draw();
    },
    yaw: () => yaw,
    /** Takes the camera there, gliding unless `atOnce`. */
    frame({ up, closer, hips: cut }: Framing, atOnce = false) {
      framing.splice(0, 3, up, closer, cut ? 1 : 0);
      if (atOnce) {
        framed.splice(0, 3, ...framing);
        stand();
      }
      draw();
    },
    listen(to: ((yaw: number, moving: boolean) => void) | null) {
      listener = to;
    },
    /** Where the camera hasn't been taken anywhere else. */
    pick: (x: number, y: number) => muscleAt(model, yaw + TURNED, x * view.width, y * view.height, view),
    draw,
    /** Draws it at once, which a page needn't wait for. */
    render,
    /** Lets go of what it keeps on the graphics chip, and isn't drawn. That's all sent there again once it's awake. */
    rest() {
      resting = true;
      geometry.dispose();
      smoothing?.rest();
      freeNow(gl);
    },
    wake() {
      if (!resting) return;
      resting = false;
      draw();
    },
    /** A picture of it as it stands, in a file. */
    async still() {
      if (resting) return null;
      // What's drawn is read before it's shown: after that, Android doesn't say what's left there.
      render(false, true);
      if (!isThere(gl)) return null;
      clearStills();
      return (await GLView.takeSnapshotAsync(gl, { format: 'png' })).uri as string;
    },
    dispose() {
      disposed = true;
      smoothing?.dispose();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      freeNow(gl);
    },
  };
}

export type TurntableScene = ReturnType<typeof createTurntable>;
