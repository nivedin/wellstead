// Colour for render.mjs: OKLab distance, and the SVG colour matrices that turn the site's burgundy stills
// (phone screens and share cards) to another accent while leaving every grey alone.
//
// The app's greys are neutral or iOS's cool greys, and every one of them has red equal to green (#1C1C1E,
// #8E8E93, #44444A ...), so they all lie in the plane R = G. A matrix that is the identity on that plane
// leaves them exactly as they are, in any colour space where R = G is kept, which both sRGB and linearRGB
// are. What is left to choose is where the one remaining direction, red minus green, goes: three numbers
// `d`, with
//
//   R' = R + d0 (R - G) / 2,   G' = G + d1 (R - G) / 2,   B' = B + d2 (R - G) / 2.
//
// Every burgundy colour has red above green, so this moves each by its own share along one line, which a
// least-squares fit points at the accent's colours. Black stays black (no offset) and alpha is untouched.

export const hexToRgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
export const rgbToHex = (rgb) =>
  '#' + rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();

export const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** Björn Ottosson's OKLab, from sRGB values 0 to 1. */
export function oklab([r, g, b]) {
  const [R, G, B] = [r, g, b].map(toLinear);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Distance in OKLab, times 100 (about 2 is just noticeable side by side). */
export function deltaE(a, b) {
  const [x, y] = [oklab(a), oklab(b)];
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/** OKLab chroma times 100: how far from grey. */
export const chroma = (rgb) => {
  const [, a, b] = oklab(rgb);
  return 100 * Math.hypot(a, b);
};

/** `fg` at `alpha` over `bg`, mixed as a page composites, in sRGB values. */
export const over = (fg, alpha, bg) => fg.map((v, i) => v * alpha + bg[i] * (1 - alpha));

/** The greys the stills must keep: black, white, neutral greys, iOS's cool greys and the app's own two. */
export const GREYS = [
  '#000000', '#FFFFFF', '#808080', '#333333', '#CCCCCC', '#111113', '#0B0B0D',
  '#1C1C1E', '#2C2C2E', '#3A3A3C', '#48484A', '#636366', '#8E8E93', '#AEAEB2', '#C7C7CC', '#E5E5EA', '#F2F2F7',
  '#44444A', '#A1A1A6',
];

export const SPACES = ['sRGB', 'linearRGB'];
const into = { sRGB: (x) => x, linearRGB: (x) => x.map(toLinear) };
const outOf = { sRGB: (x) => x, linearRGB: (x) => x.map(toSrgb) };
const clamp = (v) => Math.min(1, Math.max(0, v));

/** The 4 × 5 values of an feColorMatrix for `d`, rounded as written. */
export function matrixValues(d) {
  const r = (v) => Math.round(v * 1e4) / 1e4;
  const [a, b, c] = d.map((v) => r(v / 2));
  return [
    [r(1 + a), r(-a), 0, 0, 0],
    [r(b), r(1 - b), 0, 0, 0],
    [r(c), r(-c), 1, 0, 0],
    [0, 0, 0, 1, 0],
  ];
}

/** What the filter does to an sRGB colour (0 to 1) in `space`, with the values rounded as the SVG writes them. */
export function applyMatrix(d, rgb, space) {
  const m = matrixValues(d);
  const x = into[space](rgb);
  const y = [0, 1, 2].map((i) => clamp(m[i][0] * x[0] + m[i][1] * x[1] + m[i][2] * x[2] + m[i][4]));
  return outOf[space](y);
}

/** Nelder–Mead from one start; deterministic. */
function nelderMead(cost, start, scale) {
  const n = start.length;
  let simplex = [start, ...start.map((_, i) => start.map((v, j) => (i === j ? v + scale[j] : v)))].map((p) => ({ p, c: cost(p) }));
  for (let step = 0; step < 4000; step++) {
    simplex.sort((a, b) => a.c - b.c);
    const spread = Math.max(...simplex.slice(1).map((v) => Math.max(...v.p.map((x, j) => Math.abs(x - simplex[0].p[j]) / scale[j]))));
    if (spread < 1e-8) break;
    const centre = start.map((_, j) => simplex.slice(0, n).reduce((sum, v) => sum + v.p[j], 0) / n);
    const toward = (t) => centre.map((v, j) => v + t * (simplex[n].p[j] - v));
    const reflected = { p: toward(-1) };
    reflected.c = cost(reflected.p);
    if (reflected.c < simplex[0].c) {
      const expanded = { p: toward(-2) };
      expanded.c = cost(expanded.p);
      simplex[n] = expanded.c < reflected.c ? expanded : reflected;
    } else if (reflected.c < simplex[n - 1].c) {
      simplex[n] = reflected;
    } else {
      const contracted = { p: toward(reflected.c < simplex[n].c ? -0.5 : 0.5) };
      contracted.c = cost(contracted.p);
      if (contracted.c < Math.min(reflected.c, simplex[n].c)) simplex[n] = contracted;
      else {
        const best = simplex[0].p;
        simplex = simplex.map((v, i) => {
          if (i === 0) return v;
          const p = v.p.map((x, j) => (x + best[j]) / 2);
          return { p, c: cost(p) };
        });
      }
    }
  }
  simplex.sort((a, b) => a.c - b.c);
  return simplex[0];
}

/**
 * Fits `d` so each pair's `from` lands on its `to`, by weighted squared OKLab distance: first by least
 * squares in the space itself (a closed form, as the change is linear there), then on OKLab from there.
 */
export function fitMatrix(pairs, space) {
  const start = [0, 1, 2].map((ch) => {
    let num = 0;
    let den = 0;
    for (const { from, to, weight } of pairs) {
      const x = into[space](from);
      const y = into[space](to);
      const c = (x[0] - x[1]) / 2;
      num += weight * c * (y[ch] - x[ch]);
      den += weight * c * c;
    }
    return den > 0 ? num / den : 0;
  });
  const cost = (d) => pairs.reduce((sum, { from, to, weight }) => sum + weight * deltaE(applyMatrix(d, from, space), to) ** 2, 0);
  const found = nelderMead(cost, start, [0.2, 0.2, 0.2]);
  const d = found.p.map((v) => Math.round(v * 2e4) / 2e4);
  return { d, cost: cost(d) };
}

/** One accent's filter, as SVG. */
export function svgFilter(id, d, space) {
  const values = matrixValues(d)
    .map((row) => row.join(' '))
    .join('  ');
  return `<filter id="${id}" color-interpolation-filters="${space}" x="0" y="0" width="100%" height="100%"><feColorMatrix type="matrix" values="${values}"/></filter>`;
}
