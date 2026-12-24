import { BufferAttribute, BufferGeometry, ExtrudeGeometry, Matrix4, ShapePath, ShapeUtils, Vector2, Vector3 } from 'three';

import outlines from './letters.json';

/** Metres, along the bar and out from it. */
export const PLATE = { radius: 0.225, thickness: 0.04, step: 0.054 };
/** The space between this week's parts, in radians. */
const PART_GAP = (4.4 * Math.PI) / 180;

type Point = readonly [radius: number, along: number];

/** A plate's section: a proud rim, a dished face, a proud hub. */
const plateSection = (inner: number): Point[] => {
  const { radius, thickness: t } = PLATE;
  return [
    [inner, 0],
    [inner, t],
    [0.072, t],
    [0.082, t - 0.009],
    [0.168, t - 0.009],
    [0.182, t],
    [radius, t],
    [radius, 0],
  ];
};

/** The section with each corner turned into an arc `bevel` deep, and the way each point faces. */
function rounded(section: Point[], bevel: number) {
  const points: { r: number; x: number; nr: number; nx: number }[] = [];
  const n = section.length;
  const between = (a: Point, b: Point) => {
    const [r, x] = [b[0] - a[0], b[1] - a[1]];
    const length = Math.hypot(r, x);
    return { r: r / length, x: x / length, length };
  };
  for (let i = 0; i < n; i++) {
    const at = section[i];
    const into = between(section[(i + n - 1) % n], at);
    const out = between(at, section[(i + 1) % n]);
    const cut = Math.min(bevel, into.length * 0.45, out.length * 0.45);
    const steps = 4;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      // A curve from one side to the other, pulled towards the corner.
      const a = [at[0] - into.r * cut, at[1] - into.x * cut];
      const b = [at[0] + out.r * cut, at[1] + out.x * cut];
      const [ka, kc, kb] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
      // Going round this way, outwards is to the left.
      const nr = -(into.x * (1 - t) + out.x * t);
      const nx = into.r * (1 - t) + out.r * t;
      const length = Math.hypot(nr, nx) || 1;
      points.push({
        r: a[0] * ka + at[0] * kc + b[0] * kb,
        x: a[1] * ka + at[1] * kc + b[1] * kb,
        nr: nr / length,
        nx: nx / length,
      });
    }
  }
  return points;
}

/** Turns a section round the bar, all the way or from one angle to another with flat ends. Angle 0 is up, going away from you. */
export function lathe(section: Point[], { from = 0, to = Math.PI * 2, segments = 192, bevel = 0.002 } = {}) {
  const profile = rounded(section, bevel);
  const n = profile.length;
  const whole = Math.abs(to - from - Math.PI * 2) < 1e-6;
  const turns = Math.max(3, Math.round((segments * (to - from)) / (Math.PI * 2)));
  const position: number[] = [];
  const normal: number[] = [];
  /** How open to the light a point is: the walls between two parts are not. */
  const open: number[] = [];
  const index: number[] = [];
  for (let s = 0; s <= turns; s++) {
    const a = from + ((to - from) * s) / turns;
    const [up, away] = [Math.cos(a), -Math.sin(a)];
    for (const p of profile) {
      position.push(p.x, p.r * up, p.r * away);
      normal.push(p.nx, p.nr * up, p.nr * away);
      open.push(1);
    }
  }
  for (let s = 0; s < turns; s++) {
    for (let j = 0; j < n; j++) {
      const [a, b, c, d] = [s * n + j, (s + 1) * n + j, (s + 1) * n + ((j + 1) % n), s * n + ((j + 1) % n)];
      index.push(a, b, c, a, c, d);
    }
  }
  if (!whole) {
    const flat = profile.map((p) => new Vector2(p.r, p.x));
    const faces = ShapeUtils.triangulateShape(flat, []);
    for (const [a, side] of [[from, -1], [to, 1]] as const) {
      const start = position.length / 3;
      const [up, away] = [Math.cos(a), -Math.sin(a)];
      for (const p of profile) {
        position.push(p.x, p.r * up, p.r * away);
        normal.push(0, -Math.sin(a) * side, -Math.cos(a) * side);
        open.push(0.012);
      }
      for (const [i, j, k] of faces) index.push(start + i, start + j, start + k);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setAttribute('open', new BufferAttribute(new Float32Array(open), 1));
  geometry.setIndex(new BufferAttribute(new Uint32Array(index), 1));
  return geometry;
}

export const plateShape = () => lathe(plateSection(0.0505), { bevel: 0.004 });

/** One of the `parts` this week's plate comes in, the first at the top, going away from you. */
export function partShape(part: number, parts: number) {
  if (parts === 1) return lathe(plateSection(0.0545), { bevel: 0.0035 });
  const turn = (Math.PI * 2) / parts;
  return lathe(plateSection(0.0545), {
    from: part * turn + PART_GAP / 2,
    to: (part + 1) * turn - PART_GAP / 2,
    bevel: 0.0035,
  });
}

export const hubShape = () => {
  const t = PLATE.thickness;
  return lathe([[0.0262, -0.001], [0.0262, t + 0.003], [0.05, t + 0.003], [0.05, -0.001]], { segments: 96 });
};
export const collarShape = () => lathe([[0.02, 0], [0.02, 0.02], [0.04, 0.02], [0.04, 0]], { segments: 96, bevel: 0.003 });
/** A solid rod, its end rounded off. */
export const rodShape = (radius: number, from: number, to: number) =>
  lathe([[0.0001, from], [0.0001, to], [radius, to], [radius, from]], { segments: 64, bevel: 0.0016 });

const letters = new Map<string, BufferGeometry>();

/** A raised letter one unit tall, its middle at the middle of its line. From Inter ExtraBold, under the SIL Open Font License, with a W of our own, as Inter's crosses itself. */
function letterShape(letter: string) {
  let shape = letters.get(letter);
  if (!shape) {
    const path = new ShapePath();
    for (const [step, ...n] of outlines[letter as keyof typeof outlines].path as [string, ...number[]][]) {
      if (step === 'M') path.moveTo(n[0], n[1]);
      else if (step === 'L') path.lineTo(n[0], n[1]);
      else if (step === 'Q') path.quadraticCurveTo(n[0], n[1], n[2], n[3]);
      else if (step === 'C') path.bezierCurveTo(n[0], n[1], n[2], n[3], n[4], n[5]);
    }
    shape = new ExtrudeGeometry(path.toShapes(), { depth: 1, bevelEnabled: false, curveSegments: 8 });
    // The capitals stand 0.7275 tall.
    shape.translate(-widthOf(letter) / 2, -0.7275 / 2, 0);
    shape.setAttribute('open', new BufferAttribute(new Float32Array(shape.getAttribute('position').count).fill(1), 1));
    letters.set(letter, shape);
  }
  return shape;
}

const widthOf = (letter: string) => (letter === ' ' ? 0.32 : outlines[letter as keyof typeof outlines].width);

/** Raised words round a plate's face, over the bar or under it: each letter and where it stands, `along` the bar. */
export function wordsRound(text: string, { radius, size, along, under = false }: { radius: number; size: number; along: number; under?: boolean }) {
  const spacing = 0.12;
  const widths = [...text].map((letter) => (widthOf(letter) + spacing) * size);
  let at = -widths.reduce((sum, width) => sum + width, 0) / 2;
  const side = under ? -1 : 1;
  return [...text].flatMap((letter, i) => {
    const turn = (under ? Math.PI : 0) + ((at + widths[i] / 2) / radius) * side;
    at += widths[i];
    if (letter === ' ') return [];
    const right = new Vector3(0, -Math.sin(turn), -Math.cos(turn)).multiplyScalar(side * size);
    const up = new Vector3(0, Math.cos(turn), -Math.sin(turn)).multiplyScalar(side * size);
    const place = new Matrix4()
      .makeBasis(right, up, new Vector3(0.0045, 0, 0))
      .setPosition(along, radius * Math.cos(turn), -radius * Math.sin(turn));
    return [{ shape: letterShape(letter), place }];
  });
}
