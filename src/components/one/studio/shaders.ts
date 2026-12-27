/** The most lights one pass has. Each one's shadows are a tile of a single map, `ACROSS` tiles wide. */
export const LIGHTS = 5;
export const ACROSS = 3;
export const DOWN = 2;
/** What each light says, in vec4s: where, which way, its colour, its tile, and the four rows of its view. */
export const LAMP = 8;
/** The most things that move apart from one another, and the kinds of surface they're made of. */
export const PLACES = 60;
export const FINISHES = 9;
/** How a finish is drawn, apart from its colour. */
export const KIND = { plain: 0, turned: 1, printed: 2, floor: 3 };

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

const SEEN = `
uniform vec4 view[4];
/** Where a point is in the picture, hidden by what's nearer than it and up to so many metres behind it. */
vec4 seen(vec3 p, float back) {
  vec4 q = vec4(p, 1.0);
  float w = dot(view[3], q);
  float a = dot(view[2].xyz, view[3].xyz);
  float b = view[2].w - a * view[3].w;
  return vec4(dot(view[0], q), dot(view[1], q), (a + b / (w + back)) * w, w);
}`;

/** The lifter, moved by their bones. On its own `shape` only says where they are, for a shadow. */
export const bodyVertex = (bones: number, tints: number, shape: boolean) => `${HEAD}${SEEN}
uniform vec4 bones[${bones * 3}];
layout(location = 0) in vec4 position;
layout(location = 2) in vec4 baked;
layout(location = 3) in vec4 bone;
layout(location = 4) in vec4 weight;
${
  shape
    ? ''
    : `uniform vec4 tints[${tints}];
layout(location = 1) in vec4 normal;
out vec3 vAt;
out vec3 vNormal;
out vec4 vTint;
out vec2 vOpen;`
}
vec4 row(ivec4 b) {
  return bones[b.x] * weight.x + bones[b.y] * weight.y + bones[b.z] * weight.z + bones[b.w] * weight.w;
}
void main() {
  ivec4 b = ivec4(bone + 0.5) * 3;
  vec4 r0 = row(b);
  vec4 r1 = row(b + 1);
  vec4 r2 = row(b + 2);
  vec4 p = vec4(position.xyz, 1.0);
  vec3 at = vec3(dot(r0, p), dot(r1, p), dot(r2, p));
  ${
    shape
      ? ''
      : `vAt = at;
  vNormal = vec3(dot(r0.xyz, normal.xyz), dot(r1.xyz, normal.xyz), dot(r2.xyz, normal.xyz));
  vTint = tints[int(normal.w * 127.0 + 0.5)];
  vOpen = baked.ra;`
  }
  // What's under the muscles comes through them here and there.
  gl_Position = seen(at, baked.a < 0.8 ? 0.022 : 0.0);
}`;

/** Everything else, all of it at once: each point knows which thing it's of and what that's made of. */
export const thingVertex = (shape: boolean) => `${HEAD}${SEEN}
uniform vec4 places[${PLACES * 3}];
layout(location = 0) in vec3 position;
layout(location = 3) in vec4 which;
${
  shape
    ? ''
    : `uniform vec4 finishes[${FINISHES * 2}];
layout(location = 1) in vec4 normal;
layout(location = 2) in vec2 print;
out vec3 vAt;
out vec3 vNormal;
out vec3 vGroove;
out vec2 vPrint;
flat out vec4 vColour;
flat out vec4 vLook;`
}
void main() {
  int i = int(which.x + 0.5) * 3;
  vec4 p = vec4(position, 1.0);
  vec3 at = vec3(dot(places[i], p), dot(places[i + 1], p), dot(places[i + 2], p));
  ${
    shape
      ? ''
      : `mat3 turn = transpose(mat3(places[i].xyz, places[i + 1].xyz, places[i + 2].xyz));
  int f = int(which.y + 0.5) * 2;
  vAt = at;
  vNormal = turn * normal.xyz;
  vColour = finishes[f];
  vLook = finishes[f + 1];
  // Turned metal's grooves run round it.
  vGroove = vLook.w == ${KIND.turned}.0 ? turn * vec3(0.0, -position.z, position.y) : vec3(0.0);
  vPrint = print;`
  }
  gl_Position = seen(at, 0.0);
}`;

export const shapeFragment = `${HEAD}
void main() {}`;

/** What shines off a surface, and off turned metal. */
export const GLOSS = `
float ggx(float nh, float nl, float nv, float a) {
  float a2 = a * a;
  float d = nh * nh * (a2 - 1.0) + 1.0;
  float gv = nl * sqrt(nv * nv * (1.0 - a2) + a2);
  float gl = nv * sqrt(nl * nl * (1.0 - a2) + a2);
  return a2 / (PI * d * d) * 0.5 / max(gv + gl, 1e-5);
}
/** Turned metal spreads the light across its grooves, which run along t. */
float turnedGgx(vec3 h, vec3 l, vec3 v, vec3 n, vec3 t, float nl, float nv, float a) {
  vec3 b = cross(n, t);
  float ax = a / 0.57;
  float ay = a * 0.57;
  vec3 m = vec3(dot(h, t) / ax, dot(h, b) / ay, dot(h, n));
  float d = dot(m, m);
  float gv = nl * length(vec3(ax * dot(t, v), ay * dot(b, v), nv));
  float gl = nv * length(vec3(ax * dot(t, l), ay * dot(b, l), nl));
  return 1.0 / (PI * ax * ay * d * d) * 0.5 / max(gv + gl, 1e-5);
}`;

const LIGHT = `
const float PI = 3.14159265;
layout(location = 0) out vec4 nearColor;
layout(location = 1) out vec4 farColor;
layout(location = 2) out float floorShade;
// The eye and how many lights; the sheet the number stands on; the even light of a day, and 1 by day; the floor's middle and reach.
uniform vec4 room[4];
uniform vec4 lamps[${LIGHTS * LAMP}];
uniform sampler2D shade;

/** 1 where the light reaches. Compared here and not by the sampler, which some phones do wrongly; the passes soften it. */
float reached(int k, vec3 at) {
  vec4 p = vec4(at, 1.0);
  float w = dot(lamps[k + 7], p);
  vec3 q = vec3(dot(lamps[k + 4], p), dot(lamps[k + 5], p), dot(lamps[k + 6], p)) / w * 0.5 + 0.5;
  if (w <= 0.0 || q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 1.0;
  float nearest = texture(shade, (q.xy + lamps[k + 3].xy) / vec2(${ACROSS}.0, ${DOWN}.0)).r;
  return q.z <= nearest ? 1.0 : 0.0;
}
/** What of a lamp's light would fall here with nothing in its way, before the surface's own turn from it; and its way there. */
float falls(int k, vec3 at, out vec3 l) {
  vec3 to = lamps[k].xyz - at;
  float d2 = dot(to, to);
  l = to / sqrt(d2);
  float facing = -dot(l, lamps[k + 1].xyz);
  if (facing <= 0.0) return 0.0;
  // A soft box: its light narrows to the sides.
  float tilt = sqrt(max(1.0 - facing * facing, 0.0)) / facing;
  return max((lamps[k + 1].w - tilt) * lamps[k + 2].w, 0.0) * facing / d2;
}
${GLOSS}
/**
 * The look: how strongly it reflects head on, how much lacquer it has, and whether it's metal. Open is how little is round
 * it, and under how bright a day looks in it from below.
 */
vec3 lit(vec3 at, vec3 n, vec3 base, float rough, vec3 look, vec3 groove, float open, float under) {
  vec3 v = normalize(room[0].xyz - at);
  // The side that's seen, whichever way the surface was built; at an outline, bent back towards the eye.
  vec3 g = cross(dFdx(at), dFdy(at));
  if (dot(n, g) * dot(g, v) < 0.0) n = -n;
  float nv = dot(n, v);
  bool day = room[2].w > 0.5;
  // Seen edge-on it's thinner than a pixel, and one bright pass among many would show as dots.
  float thin = day ? 1.0 : smoothstep(0.0, 0.14, nv) * smoothstep(0.0, 0.1, abs(dot(normalize(g), v)));
  if (nv < 0.03) {
    n = normalize(n + v * (0.03 - nv));
    nv = 0.03;
  }
  float metal = look.z;
  vec3 mirror = mix(vec3(look.x), base, metal);
  vec3 matte = base * (1.0 - metal) / PI;
  vec3 sum = vec3(0.0);
  int lights = int(room[0].w);
  for (int i = 0; i < lights; i++) {
    int k = i * ${LAMP};
    vec3 l;
    float power = falls(k, at, l);
    float nl = dot(n, l);
    if (nl <= 0.0 || power <= 0.0) continue;
    if (reached(k, at + n * 0.003 + l * 0.002) < 0.5) continue;
    vec3 h = normalize(l + v);
    float nh = max(dot(n, h), 0.0);
    float edge = pow(1.0 - max(dot(h, v), 0.0), 5.0);
    vec3 f = mirror + (1.0 - mirror) * edge;
    vec3 light = matte * (1.0 - f);
    // The day's even light is told by a few ways it comes from, too few for a gloss.
    if (lamps[k].w > 0.5) {
      float a = rough * rough;
      light += f * (dot(groove, groove) > 0.0 ? turnedGgx(h, l, v, n, normalize(groove - n * dot(n, groove)), nl, nv, a) : ggx(nh, nl, nv, a));
      if (look.y > 0.0) light += look.y * (0.04 + 0.96 * edge) * ggx(nh, nl, nv, 0.04);
    }
    sum += light * lamps[k + 2].rgb * (power * nl);
  }
  if (day) {
    // What the sky looks like in it, and what the rest of the body and the page throw back.
    vec3 r = reflect(-v, n);
    float above = smoothstep(-0.2 - rough * 0.6, 0.25 + rough * 0.6, r.z);
    vec3 f = mirror + (max(vec3(1.0 - rough), mirror) - mirror) * pow(1.0 - nv, 5.0);
    sum += room[2].rgb * (f * mix(under, 1.0, above) * open + matte * PI * base * 0.16 * (0.4 + 0.6 * open));
  }
  return sum * thin;
}
/** What's nearer than the number goes in one picture, and what's behind it in the other. */
void keep(vec3 at, vec3 c) {
  // No one ray may outshine the rest: a glint in one pass would speckle the edges.
  c = min(c, vec3(1.6));
  float past = dot(room[1].xyz, at) - room[1].w;
  // The two meet with a pixel of what's solid in both, or a line would show between them.
  float seam = fwidth(past) * 1.5;
  nearColor = past > 0.0 ? vec4(0.0) : vec4(c, 1.0);
  farColor = past > -seam ? vec4(c, 1.0) : vec4(0.0);
  floorShade = 0.0;
}`;

/** `clay` is the muscles' roughness, reflection, lacquer and how dark it is between them, at rest and then at work. */
export const bodyFragment = `${HEAD}
in vec3 vAt;
in vec3 vNormal;
in vec4 vTint;
in vec2 vOpen;
uniform vec4 clay[2];
${LIGHT}
void main() {
  vec4 look = mix(clay[0], clay[1], vTint.a);
  // What's under the muscles is darker than they are.
  float surface = smoothstep(0.7, 0.95, vOpen.y);
  keep(vAt, lit(vAt, normalize(vNormal), vTint.rgb * mix(look.w, 1.0, surface), look.x, vec3(look.y, look.z, 0.0), vec3(0.0), vOpen.x, 0.12));
}`;

export const thingFragment = `${HEAD}
in vec3 vAt;
in vec3 vNormal;
in vec3 vGroove;
in vec2 vPrint;
flat in vec4 vColour;
flat in vec4 vLook;
uniform sampler2D ink;
${LIGHT}
/** By day the floor is the page itself, and only the light it doesn't get is seen on it. */
float dark(vec3 at) {
  float all = PI * room[2].g;
  float shut = 0.0;
  int lights = int(room[0].w);
  for (int i = 0; i < lights; i++) {
    int k = i * ${LAMP};
    vec3 l;
    float power = falls(k, at, l) * lamps[k + 2].g * max(l.z, 0.0);
    if (power <= 0.0) continue;
    if (lamps[k].w > 0.5) all += power;
    if (reached(k, at + l * 0.002) < 0.5) shut += power;
  }
  return shut / all;
}
void main() {
  if (vLook.w == ${KIND.printed}.0 && texture(ink, vPrint).a < 0.5) discard;
  if (vLook.w == ${KIND.floor}.0) {
    // All of it in front: it never reaches as high as the number, and cut in two it would show where.
    float off = distance(vAt.xy, room[3].xy) / room[3].z;
    bool day = room[2].w > 0.5;
    float there = 1.0 - smoothstep(day ? 0.55 : 0.3, 1.0, off);
    nearColor = farColor = vec4(0.0);
    floorShade = 0.0;
    if (day) floorShade = dark(vAt) * there;
    else nearColor = vec4(min(lit(vAt, vec3(0.0, 0.0, 1.0), vColour.rgb, vColour.w, vec3(vLook.x, 0.0, vLook.z), vec3(0.0), 1.0, 0.0), vec3(1.6)), 1.0) * there;
    return;
  }
  keep(vAt, lit(vAt, normalize(vNormal), vColour.rgb, vColour.w, vec3(vLook.x, 0.0, vLook.z), vGroove, 1.0, vLook.y));
}`;

export const wholeVertex = `${HEAD}
layout(location = 0) in vec2 corner;
out vec2 vUv;
void main() {
  vUv = corner * 0.5 + 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

/** One pass onto the ones before: what's near, what's far, and by day the floor's shadow. */
export const addFragment = `${HEAD}
layout(location = 0) out vec4 a;
layout(location = 1) out vec4 b;
layout(location = 2) out float c;
uniform sampler2D near;
uniform sampler2D far;
uniform sampler2D shade;
in vec2 vUv;
void main() {
  a = texture(near, vUv);
  b = texture(far, vUv);
  c = texture(shade, vUv).r;
}`;

/** Khronos PBR Neutral, as the rendered pictures have. */
export const NEUTRAL = `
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
}`;

/**
 * The passes' mean as a picture, its first row the top one: `part` is 1 over how many there were, then where its top and
 * foot are on the film; `fade`, how much is left under the controls, and where on the film that starts and ends; `gap`,
 * what fills a small gap between muscles, and how many pixels across one can be.
 */
export const printFragment = `${HEAD}
out vec4 o;
uniform sampler2D film;
uniform sampler2D behind;
uniform sampler2D ground;
uniform vec4 part;
uniform vec4 fade;
uniform vec4 gap;
in vec2 vUv;
const int WAYS = 12;
const int STEPS = 6;
/** In how many of the ways one can look something solid is close by. */
float closedIn(ivec2 at) {
  ivec2 most = textureSize(film, 0) - 1;
  float all = 0.0;
  for (int i = 0; i < WAYS; i++) {
    float a = (float(i) + 0.5) * 6.2831853 / float(WAYS);
    vec2 way = vec2(cos(a), sin(a)) * gap.w * 0.5 / float(STEPS);
    bool met = false;
    for (int k = 1; k <= STEPS && !met; k++) {
      met = texelFetch(film, clamp(at + ivec2(round(way * float(k))), ivec2(0), most), 0).a * part.x > 0.97;
    }
    if (met) all += 1.0 / float(WAYS);
  }
  return all;
}
/** By day: how much of a pixel nothing solid hides, and how much of its light the floor goes without there. */
vec2 bare(ivec2 at) {
  float solid = texelFetch(film, at, 0).a + texelFetch(behind, at, 0).a;
  return vec2(max(1.0 - solid * part.x, 0.0), texelFetch(ground, at, 0).r * part.x);
}
/** The same shadow without the steps the passes leave in it: like own, which is what it is here. */
float even(ivec2 at, vec2 here, float own) {
  ivec2 most = textureSize(film, 0) - 1;
  float turn = fract(52.9829189 * fract(dot(vec2(at), vec2(0.06711056, 0.00583715)))) * 6.2831853;
  for (int i = 1; i <= 44; i++) {
    float a = float(i) * 2.3999632 + turn;
    vec2 there = bare(clamp(at + ivec2(round(vec2(cos(a), sin(a)) * sqrt(float(i) / 44.0) * gap.w * 3.0)), ivec2(0), most));
    if (there.x > 0.02) here += there * (1.0 - smoothstep(0.08, 0.3, abs(there.y / there.x - own)));
  }
  return here.y / here.x;
}
/** A white room fills all but the darkest of a shadow. */
float filled(float shut) {
  return 0.62 * smoothstep(0.3, 0.95, shut);
}
${NEUTRAL}
void main() {
  float v = mix(part.y, part.z, vUv.y);
  vec4 c = texture(film, vec2(vUv.x, v)) * part.x;
  ivec2 at = ivec2(vec2(vUv.x, v) * vec2(textureSize(film, 0)));
  if (c.a < 0.97) {
    float shade = 0.0;
    if (fade.w > 0.5) {
      vec2 here = bare(at);
      float own = min(here.y / max(here.x, 0.001), 1.0);
      if (own > 0.2) shade = here.x * filled(even(at, here, own));
    }
    float closed = smoothstep(0.75, 1.0, closedIn(at));
    c += vec4(gap.rgb, 1.0) * (1.0 - c.a) * closed;
    c.a += shade * (1.0 - closed);
  }
  if (c.a <= 0.001) {
    o = vec4(0.0);
    return;
  }
  vec3 s = max(neutral(c.rgb / c.a), 0.0);
  s = mix(12.92 * s, 1.055 * pow(s, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, s));
  float a = min(c.a, 1.0) * mix(fade.x, 1.0, smoothstep(fade.y, fade.z, v));
  o = vec4(clamp(s, 0.0, 1.0) * a, a);
}`;
