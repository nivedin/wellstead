import { accents, type AccentId } from '../../constants/accents';

type Column = [number, number, number];

const rgb = (hex: string): Column => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Column;
const cross = (a: Column, b: Column): Column => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** How much brighter an accent's own red, green and blue are taken, so each muscle glows as much as burgundy's do. */
const LIFT: Record<AccentId, number> = {
  burgundy: 1,
  ember: 1,
  amber: 1.04,
  forest: 1.2,
  teal: 1.12,
  ocean: 1.12,
  indigo: 1.08,
  plum: 1.06,
};

/** The matrix with these columns, inverted: rows of 3. */
function inverse(a: Column, b: Column, c: Column): Column[] {
  const [bc, ca, ab] = [cross(b, c), cross(c, a), cross(a, b)];
  const d = a[0] * bc[0] + a[1] * bc[1] + a[2] * bc[2];
  return [bc, ca, ab].map((row) => row.map((v) => v / d) as Column);
}

/**
 * The pictures are rendered with burgundy muscles. This 3 × 3 matrix, by rows, turns their burgundy into another
 * accent and leaves every grey as it is: it keeps white, sends burgundy to the accent, and turns what's between them
 * along with it. For burgundy it changes nothing.
 */
export function accentMatrix(id: AccentId): number[] {
  const white: Column = [1, 1, 1];
  const from = rgb(accents.burgundy.gradient.left);
  const to = rgb(accents[id].gradient.left).map((v) => Math.min(1, v * LIFT[id])) as Column;
  // The third way, off the plane of the greys and burgundy, is kept as it is.
  const side = cross(white, from);
  const length = Math.hypot(...side);
  const off = side.map((v) => v / length) as Column;
  const back = inverse(white, from, off);
  return [0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => white[row] * back[0][col] + to[row] * back[1][col] + off[row] * back[2][col]));
}

/** A colour of the pictures, "#RRGGBB", as the accent has it. */
export function recolored(hex: string, id: AccentId): string {
  const c = rgb(hex);
  const m = accentMatrix(id);
  return (
    '#' +
    [0, 1, 2]
      .map((row) => m[row * 3] * c[0] + m[row * 3 + 1] * c[1] + m[row * 3 + 2] * c[2])
      .map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0'))
      .join('')
  );
}
