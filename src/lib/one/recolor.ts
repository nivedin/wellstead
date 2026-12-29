import { accents, type Accent, type AccentId } from '../../constants/accents';

type Column = [number, number, number];

const rgb = (hex: string): Column => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Column;
const cross = (a: Column, b: Column): Column => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Column, b: Column) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** How much brighter an accent's own red, green and blue are taken, so each muscle glows as much as burgundy's do. */
const LIFT: Partial<Record<AccentId, number>> = {
  amber: 1.04,
  forest: 1.2,
  teal: 1.12,
  ocean: 1.12,
  indigo: 1.08,
  plum: 1.06,
};

/** The pictures' burgundy. */
const FROM = rgb(accents.burgundy.gradient.left);

/** How much of that burgundy there is in a colour, as its dot product with this: none in a grey, and all in the burgundy itself. */
const WINE = (() => {
  const white: Column = [1, 1, 1];
  // Off the plane of the greys and burgundy there's none either.
  const across = cross(cross(white, FROM), white);
  return across.map((v) => v / dot(FROM, across)) as Column;
})();

/** How bright a colour is to the eye, as its dot product with this. */
const LUMA: Column = [0.3, 0.59, 0.11];
/** How bright a blend's dark colour ends, and its bright one begins: in the pictures, which Skia draws, and on a body GL draws live, more of which is in the light. */
const TURNS = { float3: [0.1, 0.55], vec3: [0.28, 0.7] } as const;

/** What burgundy becomes, as what's added for each part of it: where it's bright, and where it's dark. */
export type Tint = { tintHigh: number[]; tintLow: number[] };

/**
 * The pictures are rendered with burgundy muscles. This turns their burgundy into another accent and leaves every grey as
 * it is, with what's between them along with it. For burgundy it changes nothing.
 */
export function tintOf(id: AccentId): Tint {
  const { gradient, blends }: Accent = accents[id];
  const add = (hex: string) => rgb(hex).map((v, i) => Math.min(1, v * (LIFT[id] ?? 1)) - FROM[i]);
  return { tintHigh: add(blends ? gradient.right : gradient.left), tintLow: add(gradient.left) };
}

/** A colour of the pictures, "#RRGGBB", as the accent has it. How bright it is says which of a blend's two it takes, unless `high` does. */
export function recolored(hex: string, id: AccentId, high?: number): string {
  const c = rgb(hex);
  const { tintHigh, tintLow } = tintOf(id);
  const [from, to] = TURNS.float3;
  const share = Math.min(1, Math.max(0, (dot(LUMA, c) - from) / (to - from)));
  const t = high ?? share * share * (3 - 2 * share);
  const wine = dot(WINE, c);
  return (
    '#' +
    c
      .map((v, i) => v + (tintLow[i] + (tintHigh[i] - tintLow[i]) * t) * wine)
      .map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

/** The same for a shader to call, `inAccent`: a colour as it shows, and its alpha. Its uniforms are a `Tint`, and it can say where a blend's colours part itself. */
export const tintCode = (vec3: 'float3' | 'vec3', turns = TURNS[vec3].map((v) => v.toFixed(2)).join(', ')) => {
  const value = (row: Column) => `${vec3}(${row.map((v) => v.toFixed(6)).join(', ')})`;
  return `
uniform ${vec3} tintHigh;
uniform ${vec3} tintLow;
// Only what leans to burgundy is turned: a cool grey stays the grey it is.
float leans(${vec3} c) {
  return clamp((c.r - max(c.g, c.b)) / max(c.r, 0.001) * 20.0, 0.0, 1.0);
}
${vec3} inAccent(${vec3} c, float a) {
  float bright = smoothstep(${turns}, dot(c, ${value(LUMA)}) / max(a, 0.001));
  return c + mix(tintLow, tintHigh, bright) * dot(c, ${value(WINE)}) * leans(c);
}`;
};
