import { GLOSS, HEAD, KIND, LAMP, NEUTRAL } from './shaders';

/** The live lifter's lamps, and the tiles of its shadows: two each way. */
export const LAMPS = 4;
export const TILES = 2;

/** One pass has to do for each frame, so how soft a shadow is gets worked out at every point, from a few places round it. */
const LIGHT = `
const float PI = 3.14159265;
layout(location = 0) out vec4 o;
// The eye and how many lamps; the day's even light, and 1 by day; the floor's middle and reach, and how bright it all is; the
// rows of the picture where it goes into the page, at its foot and at its top.
uniform vec4 room[4];
uniform vec4 lamps[${LAMPS * LAMP}];
uniform sampler2D shade;
uniform int taps;
uniform vec3 red;
uniform vec3 green;
uniform vec3 blue;

float turned() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
}
/** How much of a lamp is seen from here, past what's in its way. Compared here and not by the sampler, which some phones do wrongly. */
float reached(int k, vec3 at, float turn) {
  vec4 p = vec4(at, 1.0);
  float w = dot(lamps[k + 7], p);
  vec3 q = vec3(dot(lamps[k + 4], p), dot(lamps[k + 5], p), dot(lamps[k + 6], p)) / w * 0.5 + 0.5;
  if (w <= 0.0 || q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 1.0;
  float sum = 0.0;
  float all = float(taps);
  for (int i = 0; i < taps; i++) {
    float a = float(i) * 2.3999632 + turn;
    vec2 to = clamp(q.xy + vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / all) * lamps[k + 3].z, 0.003, 0.997);
    sum += q.z <= texture(shade, (to + lamps[k + 3].xy) / ${TILES}.0).r ? 1.0 : 0.0;
  }
  return sum / all;
}
/** A soft box's light is gathered ahead of it, and narrows to the sides. */
float narrows(int k, float facing) {
  float tilt = sqrt(max(1.0 - facing * facing, 0.0)) / facing;
  return max((lamps[k + 1].w - tilt) * lamps[k + 2].w, 0.0);
}
float falls(int k, vec3 at, out vec3 l) {
  vec3 to = lamps[k].xyz - at;
  float d2 = dot(to, to);
  l = to / sqrt(d2);
  float facing = -dot(l, lamps[k + 1].xyz);
  if (facing <= 0.0) return 0.0;
  return narrows(k, facing) * facing / d2;
}
${GLOSS}
/** What a point of a lamp shines off here. */
vec3 shine(vec3 lamp, int k, vec3 at, vec3 n, vec3 v, float nv, float rough, vec3 mirror, float lacquer, vec3 groove) {
  vec3 to = lamp - at;
  float d2 = dot(to, to);
  vec3 l = to / sqrt(d2);
  float nl = dot(n, l);
  float facing = -dot(l, lamps[k + 1].xyz);
  if (nl <= 0.0 || facing <= 0.0) return vec3(0.0);
  vec3 h = normalize(l + v);
  float nh = max(dot(n, h), 0.0);
  float edge = pow(1.0 - max(dot(h, v), 0.0), 5.0);
  // A lamp has a size, and what it shines off is as much wider.
  float a = min(rough * rough + 0.05, 1.0);
  bool grooved = dot(groove, groove) > 0.0;
  vec3 f = (mirror + (1.0 - mirror) * edge) * (grooved ? turnedGgx(h, l, v, n, normalize(groove - n * dot(n, groove)), nl, nv, a) : ggx(nh, nl, nv, a));
  if (lacquer > 0.0) f += lacquer * (0.04 + 0.96 * edge) * ggx(nh, nl, nv, 0.09);
  return f * narrows(k, facing) * facing / d2 * nl;
}
/** The look: how strongly it reflects head on, its lacquer, and whether it's metal. Open is how little is round it, and under how bright a day looks in it from below. */
vec3 lit(vec3 at, vec3 n, vec3 base, float rough, vec3 look, vec3 groove, float open, float under) {
  vec3 v = normalize(room[0].xyz - at);
  // The side that's seen, whichever way the surface was built; at an outline, bent back towards the eye.
  vec3 g = cross(dFdx(at), dFdy(at));
  if (dot(n, g) * dot(g, v) < 0.0) n = -n;
  float nv = dot(n, v);
  if (nv < 0.03) {
    n = normalize(n + v * (0.03 - nv));
    nv = 0.03;
  }
  vec3 mirror = mix(vec3(look.x), base, look.z);
  vec3 matte = base * (1.0 - look.z) / PI;
  vec3 sum = vec3(0.0);
  float turn = turned();
  int lights = int(room[0].w);
  for (int i = 0; i < lights; i++) {
    int k = i * ${LAMP};
    vec3 l;
    float power = falls(k, at, l);
    float nl = dot(n, l);
    if (nl <= -0.2 || power <= 0.0) continue;
    float tall = lamps[k + 3].w;
    // The rims are kept off the floor, and what stands on it.
    float got = tall > 0.0 ? smoothstep(0.02, 0.5, at.z) : 1.0;
    if (got > 0.0) got *= reached(k, at + n * 0.009 + l * 0.004, turn);
    if (got <= 0.0) continue;
    vec3 light = matte * (1.0 - mirror) * power * max(nl, 0.0);
    if (tall > 0.0) {
      // Tall and narrow: what shines off it is a streak.
      vec3 streak = vec3(0.0);
      for (int s = -1; s < 2; s++) streak += shine(lamps[k].xyz + vec3(0.0, 0.0, float(s) * tall), k, at, n, v, nv, rough, mirror, look.y, groove);
      light += streak / 3.0;
    } else light += shine(lamps[k].xyz, k, at, n, v, nv, rough, mirror, look.y, groove);
    sum += light * lamps[k + 2].rgb * got;
  }
  if (room[1].w > 0.5) {
    // The sky all round, in it and on it; and what the rest of the body throws back where little of the sky is seen.
    vec3 r = reflect(-v, n);
    float above = smoothstep(-0.2 - rough * 0.6, 0.25 + rough * 0.6, r.z);
    vec3 f = mirror + (max(vec3(1.0 - rough), mirror) - mirror) * pow(1.0 - nv, 5.0);
    float sees = open * (0.62 + 0.38 * n.z);
    sum += room[1].rgb * (f * mix(under, 1.0, above) * open + matte * PI * (sees * 0.86 + base * 0.16 * (0.4 + 0.6 * open)));
  }
  return sum;
}
${NEUTRAL}
/** How much shows this far up the picture. */
float shows() {
  float y = gl_FragCoord.y;
  return smoothstep(room[3].x, room[3].y, y) * (1.0 - smoothstep(room[3].z, room[3].w, y));
}
void put(vec3 c, float a) {
  c = max(neutral(c * room[2].w), 0.0);
  c = mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  // The pictures' burgundy, turned to the accent.
  float leans = clamp((c.r - max(c.g, c.b)) / max(c.r, 0.001) * 20.0, 0.0, 1.0);
  c = mix(c, vec3(dot(red, c), dot(green, c), dot(blue, c)), leans);
  o = vec4(clamp(c, 0.0, 1.0), 1.0) * a * shows();
}`;

export const liveBody = `${HEAD}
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
  put(lit(vAt, normalize(vNormal), vTint.rgb * mix(look.w, 1.0, surface), look.x, vec3(look.y, look.z, 0.0), vec3(0.0), vOpen.x, 0.12), 1.0);
}`;

export const liveThings = `${HEAD}
in vec3 vAt;
in vec3 vNormal;
in vec3 vGroove;
in vec2 vPrint;
flat in vec4 vColour;
flat in vec4 vLook;
uniform sampler2D ink;
${LIGHT}
void main() {
  if (vLook.w == ${KIND.printed}.0 && texture(ink, vPrint).a < 0.5) discard;
  if (vLook.w == ${KIND.floor}.0) {
    float off = distance(vAt.xy, room[2].xy) / room[2].z;
    bool day = room[1].w > 0.5;
    float there = 1.0 - smoothstep(day ? 0.5 : 0.15, 0.96, off);
    if (day) {
      // The page itself, less the light it goes without.
      float shut = 0.0;
      float all = 0.0;
      int lights = int(room[0].w);
      float turn = turned();
      for (int i = 0; i < lights; i++) {
        int k = i * ${LAMP};
        vec3 l;
        float power = falls(k, vAt, l) * lamps[k + 2].g * max(l.z, 0.0);
        all += power;
        shut += power * (1.0 - reached(k, vAt + l * 0.004, turn));
      }
      o = vec4(0.0, 0.0, 0.02, 1.0) * (0.46 * smoothstep(0.02, 0.9, shut / max(all, 1e-5)) * there * shows());
      return;
    }
    // A pool of light the lifter stands in, and their shadow in it.
    vec3 l;
    falls(0, vAt, l);
    float got = reached(0, vAt + l * 0.004, turned());
    put(vec3(0.05, 0.045, 0.048) * exp(-off * off * 5.5) * (0.22 + 0.78 * got), there);
    return;
  }
  put(lit(vAt, normalize(vNormal), vColour.rgb, vColour.w, vec3(vLook.x, 0.0, vLook.z), vGroove, 1.0, vLook.y), 1.0);
}`;

/** The picture on the screen, its edges smoothed along the way they run: Android has no smoothing of its own. After FXAA. */
export const smoothFragment = `${HEAD}
out vec4 o;
uniform sampler2D film;
in vec2 vUv;
float bright(vec4 c) {
  return dot(c.rgb, vec3(0.299, 0.587, 0.114)) + c.a * 0.25;
}
void main() {
  vec2 px = 1.0 / vec2(textureSize(film, 0));
  vec4 here = texture(film, vUv);
  float m = bright(here);
  float nw = bright(texture(film, vUv + vec2(-0.5, 0.5) * px * 1.5));
  float ne = bright(texture(film, vUv + vec2(0.5, 0.5) * px * 1.5));
  float sw = bright(texture(film, vUv + vec2(-0.5, -0.5) * px * 1.5));
  float se = bright(texture(film, vUv + vec2(0.5, -0.5) * px * 1.5));
  float low = min(m, min(min(nw, ne), min(sw, se)));
  float high = max(m, max(max(nw, ne), max(sw, se)));
  if (high - low < max(0.02, high * 0.07)) {
    o = here;
    return;
  }
  vec2 way = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se));
  float least = 1.0 / (min(abs(way.x), abs(way.y)) + max((nw + ne + sw + se) * 0.03, 0.008));
  way = clamp(way * least, -8.0, 8.0) * px;
  vec4 a = 0.5 * (texture(film, vUv + way * (1.0 / 3.0 - 0.5)) + texture(film, vUv + way * (2.0 / 3.0 - 0.5)));
  vec4 b = a * 0.5 + 0.25 * (texture(film, vUv - way * 0.5) + texture(film, vUv + way * 0.5));
  float is = bright(b);
  o = is < low || is > high ? a : b;
}`;
