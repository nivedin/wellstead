import { DRAWN, EYE, SIZE } from '@/lib/onboarding/pieces';

/** What each piece sends, in the order of its list: which attribute, and how many numbers. */
export const attributes = [
  [2, 3],
  [3, 3],
  [4, 4],
  [5, 3],
  [6, 4],
  [7, 4],
  [8, 4],
] as const;
/** Bytes from one piece to the next. */
export const STRIDE = SIZE * 4;

type Column = readonly [number, number, number];
const less = (a: Column, b: Column): Column => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Column, b: Column): Column => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Column): Column => {
  const long = Math.hypot(...a);
  return [a[0] / long, a[1] / long, a[2] / long];
};
const vec = (...of: readonly number[]) => `vec${of.length}(${of.map((v) => v.toFixed(5)).join(', ')})`;

/**
 * The lamps, in metres from the middle of the screen, a thousand points each: a long one overhead, one at each side, the
 * accent's behind, and a little light from below. Where each is and what it points at, how wide and tall it is, and its light.
 */
const lamps = (
  [
    [[0.12, 0.62, 0.5], [0, -0.02, 0], 1.1, 0.26, `${vec(1, 0.89627, 0.82279)} * (5.4 * key)`],
    [[-0.62, 0.16, 0.34], [0, -0.03, 0], 0.22, 0.95, `${vec(1, 0.8796, 0.7913)} * (2.5 * key)`],
    [[0.6, 0.46, 0.02], [0, -0.03, 0], 0.24, 0.8, `${vec(1, 0.81485, 0.8388)} * (2.3 * key)`],
    [[0.1, 0.42, -0.7], [0, 0, 0], 1.1, 0.4, 'lamp * 5.0'],
    [[0.05, -0.6, 0.5], [0, 0, 0], 0.8, 0.5, vec(0.32314 * 0.75, 0.39157 * 0.75, 0.55201 * 0.75)],
  ] as const
).map(([at, aim, width, height, light]) => {
  const to = unit(less(aim, at));
  const u = unit(cross(to, [0, 1, 0]));
  return { at: vec(...at), u: vec(...u), v: vec(...cross(to, u)), to: vec(...to), half: vec(width / 2, height / 2), area: (Math.PI * width * height).toFixed(5), light };
});

/** One rounded shape, that can be a slab, a plate, a rod or a mark on a dial. */
export const pieceVertex = `#version 300 es
precision highp float;
layout(location = 0) in vec4 ring;    // the way out, and which corner
layout(location = 1) in vec3 section; // which end, how far round its edge, and 1 at its middle
layout(location = 2) in vec3 middle;
layout(location = 3) in vec3 size;
layout(location = 4) in vec4 form;    // how round, its bevel, its slant, and whether it's cast as a plate
layout(location = 5) in vec3 turn;
layout(location = 6) in vec4 color;
layout(location = 7) in vec4 skin;
layout(location = 8) in vec4 light;   // the light its lines give, and how much of it
uniform mat3 lean;
uniform vec3 pivot;
uniform vec2 screen;
uniform float mirror, ground;
out vec3 vAt, vLocal, vNormal, vHalf;
flat out mat3 vTurn;
flat out vec4 vColor, vSkin, vLight;
flat out vec3 vForm;

mat3 turned(vec3 t) {
  vec3 s = sin(t), c = cos(t);
  mat3 x = mat3(1.0, 0.0, 0.0, 0.0, c.x, s.x, 0.0, -s.x, c.x);
  mat3 y = mat3(c.y, 0.0, -s.y, 0.0, 1.0, 0.0, s.y, 0.0, c.y);
  mat3 z = mat3(c.z, s.z, 0.0, -s.z, c.z, 0.0, 0.0, 0.0, 1.0);
  return z * y * x;
}

void main() {
  vec3 half_ = max(size * 0.5, vec3(0.001));
  float corner = min(form.x, min(half_.y, half_.z));
  float bevel = min(form.y, min(corner, half_.x));
  float side = section.x, a = section.y * 1.5707963;
  vec3 p, n;
  if (section.z > 0.5) {
    p = vec3(side * half_.x, 0.0, 0.0);
    n = vec3(side, 0.0, 0.0);
  } else {
    p = vec3(side * (half_.x - bevel + bevel * sin(a)), ring.zw * (half_.yz - corner) + ring.xy * (corner - bevel + bevel * cos(a)));
    n = vec3(side * sin(a), ring.xy * cos(a));
  }
  vLocal = p;
  vHalf = half_;
  // Slanted, as the logo's strokes are.
  p.x += p.y * form.z;
  n.y -= n.x * form.z;
  mat3 all = lean * turned(turn);
  vTurn = all;
  vNormal = normalize(n);
  vec3 at = lean * (vec3(middle.x - screen.x * 0.5, screen.y * 0.5 - middle.y, middle.z) - pivot) + pivot + all * p;
  if (mirror > 0.5) at.y = 2.0 * (screen.y * 0.5 - ground) - at.y;
  vAt = at;
  vColor = color;
  vSkin = skin;
  vLight = light;
  vForm = form.wxz;
  float eye = screen.x * ${(EYE / DRAWN).toFixed(5)};
  float w = (eye - at.z) / eye;
  // What the floor shows is behind everything that stands on it.
  float deep = -at.z / (eye * 1.33333) * 0.5 + (mirror > 0.5 ? 0.5 : -0.5);
  gl_Position = vec4(at.xy / (screen * 0.5), deep * w, w);
}`;

/** The lines of light on a piece: round a plate's face and its edge, or up a bar. What's thin is light all over. */
const linesCode = `
// Lines this far apart, across something so long: 1 on a line.
float lined(float at, float size, float apart) {
  float n = max(1.0, floor(size / apart + 0.5)), each = size / n, d = abs(mod(at + size * 0.5, each) - each * 0.5), px = max(fwidth(at), 0.4);
  return smoothstep(px * 0.5 + 0.95, 0.95 - px * 0.5, d);
}
// How much of a plate's face this is.
float faceOf(vec3 n) { return smoothstep(0.8, 0.98, abs(n.x)) * vForm.x; }
vec3 givenOff(vec3 q, float face) {
  float round_ = length(vLocal.yz), at = round_ / vHalf.y;
  float thin = smoothstep(9.0, 6.0, min(vHalf.x, vHalf.y) * 2.0);
  float rings = lined(round_ - vHalf.y * 0.35, vHalf.y * 1.3, 9.5) * smoothstep(0.33, 0.36, at) * smoothstep(0.985, 0.96, at);
  float up = lined(vLocal.x, vHalf.x * 2.0, 6.4) * mix(1.0, smoothstep(1.0, 0.94, abs(q.y)), smoothstep(8.0, 16.0, vHalf.y));
  float line = mix(up * (0.62 + 0.38 * q.y), rings * (0.72 + 0.28 * q.y), face);
  line = mix(line, 1.0, thin) * vLight.a;
  // The glow round a thin mark adds to its own colour, so it starts deeper.
  return clamp(pow(max(vLight.rgb, 0.0), vec3(1.0 + 0.45 * thin)) * line, 0.0, 1.0);
}`;

const varyings = `
in vec3 vAt, vLocal, vNormal, vHalf;
flat in mat3 vTurn;
flat in vec4 vColor, vSkin, vLight;
flat in vec3 vForm;`;

/** Only their lines, for the glow round them. */
export const lightFragment = `#version 300 es
precision highp float;${varyings}
uniform float fade;
out vec4 color;
${linesCode}
void main() {
  vec3 gives = vLight.a > 0.001 ? givenOff(vLocal / vHalf, faceOf(normalize(vNormal))) : vec3(0.0);
  color = vec4(pow(gives, vec3(1.0 / 2.2)), 1.0) * fade;
}`;

/** The wall behind the pieces, with the accent's light on it, and round the logo its own. */
const wallCode = `
uniform vec2 pixels;
uniform vec3 page, pool, halo[4];
uniform vec4 poolAt, slab[4];
uniform float slant[4];
uniform float shine, ground, seed, halos, glow, drawn;
uniform sampler2D near, wide;
float hash(vec2 q) { return fract(sin(dot(q, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
// The light the lines throw round themselves.
vec3 glowAt() {
  vec2 u = gl_FragCoord.xy / pixels;
  return (texture(near, u).rgb * 0.32 + texture(wide, u).rgb * 0.5) * glow;
}
vec3 wallAt(vec2 p) {
  vec3 c = page;
  vec2 d = (p - poolAt.xy) / poolAt.zw;
  c += pool * exp(-dot(d, d) * 2.2);
  if (halos > 0.002) {
    for (int i = 0; i < 4; i++) {
      vec2 q = p - slab[i].xy;
      q.x += q.y * slant[i];
      vec2 e = abs(q) - slab[i].zw;
      float s = length(max(e, 0.0)) / drawn;
      c += halo[i] * (0.42 * exp(-s / 13.0) + 0.2 * exp(-s / 52.0) + 0.05 * exp(-s / 150.0));
      // And its light along the floor.
      float down = (p.y - ground) / drawn;
      if (shine > 0.001 && down > 0.0) {
        float across = 1.0 + down / 120.0;
        vec2 g = vec2((p.x - slab[i].x) / (slab[i].z * 1.5 * across + 26.0 * drawn), down / 105.0);
        c += halo[i] * shine * 0.2 * smoothstep(0.0, 26.0, down) * exp(-dot(g, g) * 1.1) / across;
      }
    }
  }
  if (glow > 0.0) c += glowAt();
  return c + (hash(gl_FragCoord.xy) - 0.5) * (1.7 / 255.0);
}`;

/** The pieces themselves, in the light of the lamps. */
export const pieceFragment = `#version 300 es
precision highp float;${varyings}
uniform vec2 screen;
uniform vec3 lamp;
uniform float mirror, fade, key;
out vec4 color;
${wallCode}
${linesCode}
const vec3 room = vec3(0.4, 0.4, 0.43);
const vec3 inked = vec3(0.90466, 0.87962, 0.88792);

float softBox(float at, float blur) { return smoothstep(1.0 + blur, 1.0 - blur, abs(at)) * min(1.0, 1.0 / blur); }
vec3 seen(vec3 at, vec3 r, float spread, vec3 lampAt, vec3 u, vec3 v, vec3 to, vec2 half_, vec3 light) {
  float t = dot(lampAt - at, to) / dot(r, to);
  if (t <= 0.0) return vec3(0.0);
  vec3 hit = at + r * t - lampAt;
  vec2 blur = max(spread * t / half_, 0.14);
  return light * softBox(dot(hit, u) / half_.x, blur.x) * softBox(dot(hit, v) / half_.y, blur.y);
}
// The lamps as a surface this rough mirrors them, and the room behind them.
vec3 mirrored(vec3 at, vec3 r, float spread, float metal) {
  float above = smoothstep(-0.5, 0.9, r.y), band = exp(-pow((r.y - 0.12) / (0.16 + spread), 2.0));
  vec3 sum = room * 0.012 + metal * metal * metal * room * (0.012 + 0.15 * above * above + 0.13 * band);
${lamps.map((l) => `  sum += seen(at, r, spread, ${l.at}, ${l.u}, ${l.v}, ${l.to}, ${l.half}, ${l.light} / ${l.area});`).join('\n')}
  return sum;
}
// A box is wide, so its light wraps a little way round.
vec3 falls(vec3 at, vec3 n, vec3 lampAt, vec3 to, vec3 light) {
  vec3 l = lampAt - at;
  float d2 = dot(l, l);
  l /= sqrt(d2);
  return light * max((dot(n, l) + 0.12) / 1.12, 0.0) * max(-dot(l, to), 0.0) / (3.14159 * d2);
}

float stroke(vec2 p, float x, float y, float h, float slant) {
  p -= vec2(x, y);
  vec2 d = abs(vec2(p.x - p.y * slant, p.y)) - vec2(156.25, h);
  return max(d.x * 0.97, d.y);
}
// The logo, in its own units, from its middle.
float logo(vec2 p) {
  return min(min(stroke(p, -546.9, 0.0, 500.0, -0.25), stroke(p, -171.9, -125.0, 375.0, 0.25)), min(stroke(p, 171.9, -125.0, 375.0, -0.25), stroke(p, 546.9, 0.0, 500.0, 0.25)));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, pixels.y - gl_FragCoord.y) / pixels * screen;
  // The floor shows a piece for a hand's width, and below that there's only the wall.
  float under = 0.0;
  if (mirror > 0.5) {
    under = (screen.y * 0.5 - ground) - vAt.y;
    if (under < 0.0 || under > 150.0) {
      color = vec4(wallAt(p), 1.0);
      return;
    }
  }
  vec3 smooth_ = normalize(vNormal), n = smooth_, q = vLocal / vHalf, base = vColor.rgb;
  float metal = vSkin.x, rough = vSkin.y, coat = vSkin.z, occ = 1.0;
  // A flat front is a little full, so light runs over it.
  float front = smoothstep(0.6, 1.0, abs(n.z)) * (1.0 - smoothstep(0.55, 0.95, vForm.y / min(vHalf.y, vHalf.z)));
  n = normalize(n + vec3(q.x * 0.2, q.y * 0.16, 0.0) * front * sign(n.z));
  // A plate's face: a proud rim, a dish and a proud hub.
  float face = faceOf(n);
  if (face > 0.001) {
    float at = length(vLocal.yz) / vHalf.y;
    vec2 out_ = normalize(vLocal.yz + 1e-5);
    float rise = exp(-pow((at - 0.775) / 0.022, 2.0)), fall = exp(-pow((at - 0.34) / 0.024, 2.0));
    float lip = exp(-pow((at - 0.235) / 0.02, 2.0)), edge = smoothstep(0.95, 1.0, at);
    n = normalize(n + vec3(0.0, out_ * (fall * 1.1 - rise * 1.15 - lip * 0.9 + edge * 0.8)) * face);
    occ *= 1.0 - face * (0.42 * exp(-pow((at - 0.73) / 0.045, 2.0)) + 0.4 * exp(-pow((at - 0.395) / 0.045, 2.0)));
    float hub = smoothstep(0.245, 0.235, at) * face;
    base = mix(base, vec3(0.62), hub);
    metal = mix(metal, 1.0, hub);
    rough = mix(rough, 0.24, hub);
    coat = mix(coat, 0.0, hub);
    occ *= mix(1.0, 0.05, smoothstep(0.115, 0.1, at) * face);
    if (vSkin.w > 0.001) {
      float d = logo(vec2(-vLocal.z * sign(vLocal.x), vLocal.y - vHalf.y * 0.555) / (vHalf.y * 0.00026)), px = fwidth(d);
      float on = smoothstep(px, -px, d) * vSkin.w * face;
      base = mix(base, inked, on);
      metal = mix(metal, 0.1, on);
    }
  }
  vec3 gives = vLight.a > 0.001 ? givenOff(q, face) : vec3(0.0);
  n = normalize(vTurn * n);
  vec3 facing = normalize(vTurn * smooth_);
  float metres = ${(DRAWN / 1000).toFixed(4)} / screen.x;
  vec3 at = vAt * metres, v = normalize(vec3(0.0, 0.0, ${(EYE / 1000).toFixed(1)}) - at);
  if (mirror > 0.5) {
    n.y = -n.y;
    v.y = -v.y;
    at.y = 2.0 * (screen.y * 0.5 - ground) * metres - at.y;
  }
  if (dot(n, v) < 0.0) n = -n;
  float nv = max(dot(n, v), 0.0);
  vec3 lit = room * 0.04;
${lamps.map((l) => `  lit += falls(at, n, ${l.at}, ${l.to}, ${l.light});`).join('\n')}
  float a = rough * rough;
  vec3 r = reflect(-v, n), f0 = mix(vec3(0.04), base, metal);
  vec3 f = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
  vec3 c = base * (1.0 - metal) * lit / 3.14159;
  // Lines of light show the shape themselves, so the lamps are quiet on what has them.
  float quiet = mix(1.0, 0.22, clamp(vLight.a * 8.0, 0.0, 1.0));
  c += f * mirrored(at, r, a * 1.7, metal) * quiet;
  float shell = (0.04 + 0.96 * pow(1.0 - nv, 5.0)) * coat * quiet;
  if (shell > 0.002 && vLight.a < 0.01) c += shell * mirrored(at, r, 0.05, 0.0);
  c *= occ;
  c = clamp(c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0) * (1.0 - 0.86 * clamp(vColor.a, 0.0, 1.0));
  // What a piece gives off itself, laid over what falls on it, so its colour stays its own. Its rim gives less.
  float rim = smoothstep(0.55, 1.0, max(abs(q.x), abs(q.y))) * step(0.5, vColor.a);
  c = 1.0 - (1.0 - c) * (1.0 - clamp(base * vColor.a * (1.0 - 0.16 * rim) * (0.93 + 0.07 * q.y), 0.0, 1.0));
  c = 1.0 - (1.0 - c) * (1.0 - gives);
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  // Its outline, smooth over the last pixel or so of it: an edge turns away as it ends.
  float turns = dot(facing, v);
  turns *= abs(turns);
  float there = clamp(0.7 * turns / max(fwidth(turns), 1e-5), 0.0, 1.0);
  // Round its front there may be a side that's seen almost along: that's as much of a pixel as it covers, and before it is no outline.
  vec3 out_ = vec3(smooth_.x, smooth_.y + smooth_.x * vForm.z, smooth_.z), looks = v * vTurn;
  looks.x -= looks.y * vForm.z;
  vec3 far = abs(looks), axis = far.z >= max(far.x, far.y) ? vec3(0.0, 0.0, 1.0) : far.x >= far.y ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  float ahead = dot(out_, axis);
  vec3 aside = out_ - axis * ahead;
  ahead *= sign(dot(looks, axis));
  float shows = clamp(dot(aside, looks) / max(length(aside), 1e-4) * dot(far, axis) * dot(vHalf, axis) * 2.0 * pixels.x / screen.x - 0.5, 0.0, 1.0);
  there = fade * (ahead < -0.02 ? there : mix(shows, max(there, shows), smoothstep(0.01, 0.05, ahead)));
  // It's solid, so that nothing behind it is worked out; what shows through its outline, and in the floor, is the wall.
  if (mirror > 0.5) there *= shine * exp(-under / 36.0) * smoothstep(150.0, 120.0, under);
  else if (glow > 0.0) c += glowAt();
  if (there < 0.996) c = mix(wallAt(p), c, there);
  color = vec4(c, 1.0);
}`;

/** What covers the screen, or a small picture of it: `p` is where on it, in points. */
export const sheetVertex = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
uniform vec2 screen;
out vec2 p;
void main() {
  p = vec2(corner.x * 0.5 + 0.5, 0.5 - corner.y * 0.5) * screen;
  gl_Position = vec4(corner, 1.0, 1.0);
}`;

/** The wall alone. */
export const wallFragment = `#version 300 es
precision highp float;
in vec2 p;
out vec4 color;
${wallCode}
void main() { color = vec4(wallAt(p), 1.0); }`;

/** Blurs one small picture into another, so far each way. */
export const softenFragment = `#version 300 es
precision highp float;
in vec2 p;
uniform sampler2D from;
uniform vec2 by, screen;
out vec4 color;
void main() {
  vec2 u = vec2(p.x / screen.x, 1.0 - p.y / screen.y);
  vec3 sum = texture(from, u).rgb * 0.1964;
  sum += (texture(from, u + by * 1.4118).rgb + texture(from, u - by * 1.4118).rgb) * 0.2969;
  sum += (texture(from, u + by * 3.2941).rgb + texture(from, u - by * 3.2941).rgb) * 0.0945;
  sum += (texture(from, u + by * 5.1765).rgb + texture(from, u - by * 5.1765).rgb) * 0.0104;
  color = vec4(sum, 1.0);
}`;
