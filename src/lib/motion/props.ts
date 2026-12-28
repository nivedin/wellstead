import type { Vec3 } from './pose';

/**
 * The equipment, each piece a list of simple shapes in its own space (Blender's: Z up): a cylinder along
 * X of `[radius, length]` with `sides` round it; a box of `[x, y, z]`, its edges rounded by `round`; or a
 * lathe, an outline of `[x, radius]` points turned round X. Each is turned by `turn` degrees (XYZ) about
 * its own middle.
 *
 * A part that `moves` is a machine's moving part: a weight stack rises with the cable or the lever, and an
 * arm swings about the clip's `arc` with the pad at its end. The rest stand still.
 */
export type PropPart = (
  | { kind: 'cylinder'; size: readonly [number, number]; sides: number }
  | { kind: 'box'; size: Vec3; round?: number }
  | { kind: 'lathe'; outline: readonly (readonly [number, number])[]; sides: number; closed?: boolean }
) & { at: Vec3; material: PropMaterial; turn?: Vec3; moves?: PropMotion };

/** Powder-coated frames, bright steel (bars, rods, pins), cast iron (plates, the stack) and upholstery. */
export type PropMaterial = 'frame' | 'steel' | 'iron' | 'pad';
export type PropMotion = 'stack' | 'arm';

const DEG = 180 / Math.PI;

const cylinder = (r: number, length: number, at: Vec3 = [0, 0, 0], material: PropMaterial = 'steel', sides = 24, turn?: Vec3): PropPart => ({
  kind: 'cylinder',
  size: [r, length],
  at,
  material,
  sides,
  ...(turn && { turn }),
});

const box = (size: Vec3, at: Vec3, material: PropMaterial = 'frame', turn?: Vec3): PropPart => ({ kind: 'box', size, at, material, ...(turn && { turn }) });

/** Upholstery: a box with its edges rounded. */
const cushion = (size: Vec3, at: Vec3, turn?: Vec3, round = 0.025): PropPart => ({ kind: 'box', size, at, material: 'pad', round, ...(turn && { turn }) });

const mid = (a: Vec3, b: Vec3): Vec3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/** A rod of radius `r` from one point to another, in any direction. */
function rod(from: Vec3, to: Vec3, r: number, material: PropMaterial = 'steel', sides = 16): PropPart {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const length = Math.hypot(d[0], d[1], d[2]);
  // X turned up about Y, then round about Z, comes to the rod's direction.
  const turn: Vec3 = [0, -Math.asin(d[2] / length) * DEG, Math.atan2(d[1], d[0]) * DEG];
  return cylinder(r, length, mid(from, to), material, sides, turn);
}

/** A square tube `w` wide (X) and `t` thick from one point to another in the YZ plane: a frame member. */
function beam(from: Vec3, to: Vec3, w = 0.07, t = w, material: PropMaterial = 'frame'): PropPart {
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  return box([w, Math.hypot(dy, dz), t], mid(from, to), material, [Math.atan2(dz, dy) * DEG, 0, 0]);
}

/** A tube standing from `from` (the floor) up to `top`. */
const post = (x: number, y: number, top: number, w = 0.07, from = 0): PropPart => box([w, w, top - from], [x, y, (top + from) / 2]);

const lathe = (outline: readonly (readonly [number, number])[], at: Vec3, material: PropMaterial, sides = 32, closed = false): PropPart => ({
  kind: 'lathe',
  outline,
  at,
  material,
  sides,
  ...(closed && { closed }),
});

/** A flat ring round X, `r` inside and `R` outside, `w` wide: a collar, a clip's ring. */
const ring = (r: number, R: number, w: number, at: Vec3, material: PropMaterial = 'steel', sides = 16): PropPart =>
  lathe(
    [
      [-w / 2, r],
      [-w / 2, R],
      [w / 2, R],
      [w / 2, r],
    ],
    at,
    material,
    sides,
    true,
  );

/** A point given in a frame turned `deg` about X, from `origin`. */
function inFrame(deg: number, [x, y, z]: Vec3, origin: Vec3 = [0, 0, 0]): Vec3 {
  const a = deg / DEG;
  return [origin[0] + x, origin[1] + y * Math.cos(a) - z * Math.sin(a), origin[2] + y * Math.sin(a) + z * Math.cos(a)];
}

const moving = (motion: PropMotion, parts: PropPart[]): PropPart[] => parts.map((p) => ({ ...p, moves: motion }));

/** A piece's parts on both sides, `k` 1 for +X and -1 for -X. */
const both = (make: (k: 1 | -1) => PropPart[]): PropPart[] => [...make(1), ...make(-1)];

/** A rubber foot at the end of a floor bar. */
const foot = (x: number, y: number): PropPart => box([0.06, 0.075, 0.045], [x, y, 0.0225], 'pad');

/**
 * A cast plate of radius `r` across X at `x`, `width` at its rim: a raised rim and hub with a thinner web
 * between, round a bore that fits the sleeve.
 */
function plate(r: number, width: number, at: Vec3): PropPart {
  const h = width / 2;
  const web = h * 0.55;
  const hub = Math.min(0.085, r * 0.42);
  return lathe(
    [
      [-h * 0.8, 0.027],
      [-h, 0.036],
      [-h, hub - 0.012],
      [-web, hub],
      [-web, r - 0.038],
      [-h, r - 0.026],
      [-h, r - 0.01],
      [-h * 0.75, r],
      [h * 0.75, r],
      [h, r - 0.01],
      [h, r - 0.026],
      [web, r - 0.038],
      [web, hub],
      [h, hub - 0.012],
      [h, 0.036],
      [h * 0.8, 0.027],
    ],
    at,
    'iron',
    32,
    true,
  );
}

/** An Olympic bar `half` long each side, its sleeves `sleeve` long, loaded at `plateAt`. */
function barbell(plateR = 0.225, half = 1.1, sleeve = 0.42, plateAt = [0.74, 0.795], plateWidth = 0.045): PropPart[] {
  const inner = half - sleeve;
  return [
    cylinder(0.014, inner * 2, [0, 0, 0], 'steel', 16),
    ...both((k) => [
      cylinder(0.025, sleeve, [(half - sleeve / 2) * k, 0, 0], 'steel', 20),
      // The collar where the sleeve meets the shaft.
      lathe(
        [
          [-0.012 * k, 0.014],
          [-0.01 * k, 0.034],
          [0.01 * k, 0.034],
          [0.014 * k, 0.025],
        ],
        [inner * k, 0, 0],
        'steel',
        20,
      ),
      ...plateAt.map((x) => plate(plateR, plateWidth, [x * k, 0, 0])),
      ring(0.025, 0.036, 0.024, [(plateAt[plateAt.length - 1] + plateWidth / 2 + 0.014) * k, 0, 0]),
    ]),
  ];
}

/** A round dumbbell: iron heads with rounded edges on a steel handle. */
function dumbbell(): PropPart[] {
  const head = (k: 1 | -1) =>
    lathe(
      (
        [
          [0.066, 0.016],
          [0.068, 0.029],
          [0.076, 0.031],
          [0.077, 0.052],
          [0.082, 0.058],
          [0.13, 0.058],
          [0.136, 0.052],
          [0.137, 0.02],
          [0.137, 0],
        ] as const
      ).map(([x, r]) => [x * k, r] as const),
      [0, 0, 0],
      'iron',
      28,
    );
  return [cylinder(0.016, 0.134, [0, 0, 0], 'steel', 16), head(1), head(-1)];
}

/** Where a kettlebell's ball is under the middle of its handle, and its radius. */
const BELL = 0.172;
const BALL = 0.096;
/** A kettlebell by the handle, both hands on it: the handle along X, its horns down to a ball with a flat foot. */
function kettlebell(): PropPart[] {
  // Round the upright, which a lathe turns about X: the ball from its top to the foot it stands on.
  const ball = Array.from({ length: 19 }, (_, i) => {
    const a = (i / 18) * Math.PI * 0.86;
    return [Math.cos(a) * BALL, Math.sin(a) * BALL] as const;
  });
  const [last] = ball[ball.length - 1];
  return [
    cylinder(0.0165, 0.1, [0, 0, 0], 'steel', 20),
    ...both((k) => [
      rod([0.05 * k, 0, 0], [0.068 * k, 0, -0.018], 0.0165, 'steel', 20),
      rod([0.068 * k, 0, -0.018], [0.071 * k, 0, -0.05], 0.0165, 'steel', 20),
      rod([0.071 * k, 0, -0.05], [0.05 * k, 0, -0.106], 0.0175, 'iron', 20),
    ]),
    { ...lathe([...ball, [last, 0]], [0, 0, -BELL], 'iron', 36), turn: [0, -90, 0] },
  ];
}

/**
 * A flat bench, its pad along Y with its top 0.45 up: a spine under the pad on an upright at each end,
 * each on a floor bar with rubber feet.
 */
function bench(): PropPart[] {
  return [
    cushion([0.29, 1.18, 0.07], [0, 0, 0.415]),
    box([0.25, 1.1, 0.014], [0, 0, 0.373]),
    box([0.07, 1.0, 0.05], [0, 0, 0.341]),
    ...[-0.47, 0.47].flatMap((y) => [post(0, y, 0.316, 0.065, 0.07), box([0.44, 0.065, 0.05], [0, y, 0.045]), foot(0.2, y), foot(-0.2, y)]),
  ];
}

/**
 * An adjustable bench: the seat towards -Y, the back pad hinged at the seat's end and raised `back`
 * degrees, its top on the slope; a strut from the ladder on the spine holds it.
 */
function adjustableBench(back: number): PropPart[] {
  const a = back / DEG;
  const pad = 0.8;
  const hinge: Vec3 = [0, -0.08, 0.45];
  /** A point `s` up the back pad's slope from the hinge and `below` under its top. */
  const along = (s: number, below: number): Vec3 => [0, hinge[1] + s * Math.cos(a) + below * Math.sin(a), hinge[2] + s * Math.sin(a) - below * Math.cos(a)];
  const middle = along(pad / 2, 0.0375);
  const strutTop = along(pad * 0.42, 0.1);
  const strutFoot: Vec3 = [0, Math.min(0.46, strutTop[1] + 0.22), 0.11];
  return [
    cushion([0.29, 0.4, 0.075], [0, -0.3, 0.4125]),
    cushion([0.29, pad, 0.075], middle, [back, 0, 0]),
    box([0.25, pad - 0.06, 0.014], along(pad / 2, 0.082), 'frame', [back, 0, 0]),
    box([0.25, 0.36, 0.014], [0, -0.3, 0.368]),
    // The spine along the floor, the seat's post, the hinge and the back's strut.
    box([0.08, 1.16, 0.055], [0, 0, 0.0725]),
    post(0, -0.3, 0.361, 0.065, 0.1),
    beam([0, -0.22, 0.36], [0, -0.06, 0.42], 0.06, 0.04),
    beam(strutFoot, strutTop, 0.055, 0.04),
    beam(along(pad * 0.2, 0.1), along(pad * 0.75, 0.1), 0.06, 0.04),
    // The ladder the strut's foot stands in.
    ...[0.1, 0.18, 0.26, 0.34, 0.42].map((y) => box([0.1, 0.018, 0.03], [0, y, 0.115], 'steel')),
    // Floor bars: wheels at the front, feet at the back, a handle to pull it by.
    box([0.46, 0.065, 0.05], [0, -0.56, 0.045]),
    box([0.46, 0.065, 0.05], [0, 0.56, 0.045]),
    ...both((k) => [cylinder(0.038, 0.03, [0.25 * k, -0.6, 0.038], 'pad', 20), foot(0.2 * k, 0.56)]),
    beam([0, 0.58, 0.07], [0, 0.7, 0.2], 0.05, 0.035),
    cylinder(0.016, 0.2, [0, 0.71, 0.21], 'pad', 16),
  ];
}

/** An EZ bar: shorter, with lighter plates. Its bends aren't drawn: the hands hold its straight parts. */
const ezBar = () => barbell(0.16, 0.65, 0.24, [0.44, 0.48], 0.035);

/** The swivel and ring a cable clips to, above a handle's middle. */
const swivel = (): PropPart[] => [rod([0, 0, 0.012], [0, 0, 0.05], 0.009, 'steel', 12), ring(0.014, 0.022, 0.01, [0, 0, 0.066], 'steel', 16)];

/** A straight cable bar, rubber grips towards its ends. */
const cableBar = (): PropPart[] => [
  cylinder(0.014, 0.5, [0, 0, 0], 'steel', 16),
  cylinder(0.022, 0.05, [0, 0, 0], 'steel', 16),
  ...both((k) => [cylinder(0.019, 0.13, [0.18 * k, 0, 0], 'pad', 16), cylinder(0.02, 0.012, [0.252 * k, 0, 0], 'steel', 16)]),
  ...swivel(),
];

/** A wide lat bar, its ends padded and turned down past the hands. */
const latBar = (): PropPart[] => [
  cylinder(0.014, 1.04, [0, 0, 0], 'steel', 16),
  cylinder(0.022, 0.05, [0, 0, 0], 'steel', 16),
  ...both((k) => [cylinder(0.02, 0.2, [0.44 * k, 0, 0], 'pad', 16), rod([0.515 * k, 0, 0], [0.6 * k, 0, -0.045], 0.014, 'steel', 16)]),
  ...swivel(),
];

/** A rope's end in the fist, its stopper beyond the hand: one per hand, along its own X. */
const ropeEnd = (): PropPart[] => [
  cylinder(0.016, 0.13, [0, 0, 0], 'pad', 12),
  lathe(
    [
      [0.06, 0],
      [0.06, 0.02],
      [0.068, 0.028],
      [0.09, 0.028],
      [0.098, 0.018],
      [0.098, 0],
    ],
    [0, 0, 0],
    'pad',
    16,
  ),
];

/** A D-handle: a rubber grip, steel straps from its ends meeting at a ring above. */
const handle = (): PropPart[] => [
  cylinder(0.017, 0.12, [0, 0, 0], 'pad', 16),
  ...both((k) => [cylinder(0.02, 0.01, [0.065 * k, 0, 0], 'steel', 16), rod([0.068 * k, 0, 0], [0.012 * k, 0, 0.095], 0.006, 'steel', 10)]),
  ring(0.012, 0.02, 0.012, [0, 0, 0.105]),
];

/** A pull-up bar at its middle, posts to the floor standing on long feet. */
const pullupBar = (height = 2.3): PropPart[] => [
  cylinder(0.016, 1.5, [0, 0, 0], 'steel', 16),
  ...both((k) => [
    box([0.075, 0.075, height + 0.06], [0.72 * k, 0, -height / 2 + 0.03]),
    box([0.075, 0.9, 0.05], [0.72 * k, 0, -height + 0.025]),
    box([0.075, 0.06, 0.04], [0.72 * k, 0.45, -height + 0.02], 'pad'),
    box([0.075, 0.06, 0.04], [0.72 * k, -0.45, -height + 0.02], 'pad'),
  ]),
];

/** One parallel dip bar along its X at its middle, a rubber grip on it, standing on two posts. */
const dipBar = (height = 1.25): PropPart[] => [
  cylinder(0.02, 0.62, [0, 0, 0], 'steel', 16),
  cylinder(0.023, 0.3, [0, 0, 0], 'pad', 16),
  ...both((k) => [box([0.06, 0.06, height], [0.28 * k, 0, -height / 2 - 0.02]), box([0.06, 0.4, 0.045], [0.28 * k, 0, -height + 0.0225])]),
];

/**
 * A weight stack of `count` plates `size` across, its foot `z0` up, between two guide rods `rods` either
 * side of its middle reaching `top`. The plates, their top and the selector pin rise with the lift.
 */
function stack(at: Vec3, count: number, size: [number, number] = [0.3, 0.2], rods = 0.12, top = 2.2): PropPart[] {
  const [x, y, z0] = at;
  const pitch = 0.03;
  const height = z0 + pitch * count;
  const pin = z0 + pitch * (Math.floor(count / 3) + 0.5);
  return [
    ...both((k) => [rod([x + rods * k, y, 0.06], [x + rods * k, y, top], 0.011, 'steel', 12), cylinder(0.025, 0.04, [x + rods * k, y, 0.06], 'pad', 12, [0, 90, 0])]),
    // The cable from the top plate up over the pulleys: it stays, the stack rising round it.
    rod([x, y, height + 0.1], [x, y, top], 0.004, 'steel', 8),
    ...moving('stack', [
      ...Array.from({ length: count }, (_, i) => box([size[0], size[1], pitch - 0.004], [x, y, z0 + pitch * (i + 0.5)], 'iron')),
      box([size[0] + 0.02, size[1] + 0.02, 0.03], [x, y, height + 0.015]),
      rod([x, y, z0 - 0.02], [x, y, height + 0.12], 0.008, 'steel', 10),
      rod([x + size[0] / 2 - 0.01, y, pin], [x + size[0] / 2 + 0.05, y, pin], 0.007, 'steel', 10),
    ]),
  ];
}

/**
 * A cable column standing at its foot, its front 0.08 forward, an arm at its top reaching 0.3 towards
 * +Y for a high pulley; the weight stack behind it. The pulleys are drawn with their cables.
 */
const cableTower = (): PropPart[] => [
  ...both((k) => [box([0.06, 0.6, 0.05], [0.22 * k, -0.18, 0.025]), post(0.22 * k, -0.42, 2.36, 0.06, 0.05), box([0.06, 0.48, 0.06], [0.22 * k, -0.18, 2.33])]),
  box([0.5, 0.06, 0.05], [0, 0.09, 0.025]),
  box([0.5, 0.06, 0.05], [0, -0.45, 0.025]),
  post(0, 0.03, 2.36, 0.1),
  box([0.5, 0.06, 0.06], [0, 0.03, 2.33]),
  box([0.5, 0.06, 0.06], [0, -0.42, 2.33]),
  box([0.08, 0.34, 0.07], [0, 0.17, 2.31]),
  cylinder(0.05, 0.03, [0, -0.2, 2.25], 'iron', 24),
  ...stack([0, -0.2, 0.08], 15),
];

/** A moving arm's hub: a disc a little wider than the arm. */
const hub = (at: Vec3, r = 0.06): PropPart => cylinder(r, 0.06, at, 'frame', 24);

/** Where the leg extension's arm turns, beside the knee, and its axle end at the start of the rep. */
export const LEG_EXTENSION_PIVOT: Vec3 = [0, -0.334, 0.554];
/**
 * A leg extension: the seat 0.54 up facing -Y, the back pad behind; an arm on the right swings from beside
 * the knee down to the roller; the stack stands on the left.
 */
function legExtension(): PropPart[] {
  const pivot: Vec3 = [0.3, LEG_EXTENSION_PIVOT[1], LEG_EXTENSION_PIVOT[2]];
  const end: Vec3 = [0.3, -0.45, 0.26];
  return [
    ...both((k) => [box([0.06, 1.0, 0.05], [0.24 * k, 0.05, 0.025])]),
    box([0.54, 0.06, 0.05], [0, -0.45, 0.025]),
    box([0.54, 0.06, 0.05], [0, 0.55, 0.025]),
    // The seat on its post, the back on a strut.
    cushion([0.42, 0.46, 0.08], [0, 0.03, 0.5]),
    box([0.38, 0.42, 0.014], [0, 0.03, 0.453]),
    box([0.08, 0.44, 0.05], [0, 0.04, 0.42]),
    post(0, 0.1, 0.395, 0.08, 0.05),
    cushion([0.42, 0.075, 0.62], [0, 0.29, 0.86], [-12, 0, 0]),
    box([0.38, 0.014, 0.58], [0, 0.338, 0.87], 'frame', [-12, 0, 0]),
    beam([0, 0.5, 0.05], [0, 0.38, 0.86], 0.08),
    beam([0, 0.2, 0.42], [0, 0.4, 0.42], 0.06, 0.05),
    // Handles beside the seat.
    ...both((k) => [post(0.27 * k, 0.12, 0.56, 0.04, 0.42), rod([0.27 * k, 0.12, 0.42], [0.04 * k, 0.12, 0.42], 0.018, 'frame', 12), rod([0.27 * k, 0.02, 0.58], [0.27 * k, 0.2, 0.58], 0.017, 'pad', 16)]),
    // The pivot's post, and the arm with its hub.
    beam([0.3, -0.25, 0.05], [0.3, pivot[1] + 0.03, pivot[2] - 0.05], 0.07),
    beam([0.3, 0.0, 0.42], [0.3, pivot[1] + 0.05, pivot[2] - 0.02], 0.06),
    rod([0.04, 0.0, 0.42], [0.3, 0.0, 0.42], 0.02, 'frame', 12),
    ...moving('arm', [hub(pivot), beam(pivot, end, 0.05, 0.05), hub(end, 0.03)]),
    // The stack behind the seat, where the side view sees it rise.
    ...both((k) => [post(-0.2 + 0.15 * k, 0.78, 1.3, 0.06, 0.05)]),
    box([0.36, 0.06, 0.05], [-0.2, 0.78, 1.33]),
    box([0.42, 0.06, 0.05], [-0.07, 0.78, 0.025]),
    box([0.06, 0.24, 0.05], [-0.2, 0.67, 0.025]),
    ...stack([-0.2, 0.78, 0.08], 10, [0.22, 0.16], 0.085, 1.28),
  ];
}

/** A roller pad across X, its axle reaching the arm on the right. */
const roller = (): PropPart[] => [
  lathe(
    [
      [-0.2, 0.012],
      [-0.2, 0.04],
      [-0.192, 0.052],
      [-0.18, 0.055],
      [0.18, 0.055],
      [0.192, 0.052],
      [0.2, 0.04],
      [0.2, 0.012],
    ],
    [0, 0, 0],
    'pad',
    24,
  ),
  cylinder(0.012, 0.52, [0.06, 0, 0], 'steel', 12),
];

/** Where the lying leg curl's arm turns, beside the knee. */
export const LEG_CURL_PIVOT: Vec3 = [0, 0.421, 0.722];
/**
 * A lying leg curl: the pad along Y, its top 0.62 up, the knees just past its end at +Y; the arm swings
 * from beside the knee to the roller behind the ankles; the stack stands on the left.
 */
function legCurlBench(): PropPart[] {
  const pivot: Vec3 = [0.3, LEG_CURL_PIVOT[1], LEG_CURL_PIVOT[2]];
  const end: Vec3 = [0.3, 0.82, 0.8];
  return [
    cushion([0.36, 1.28, 0.08], [0, -0.25, 0.58]),
    box([0.32, 1.22, 0.014], [0, -0.25, 0.533]),
    box([0.08, 1.2, 0.06], [0, -0.25, 0.496]),
    ...[-0.75, 0.25].flatMap((y) => [post(0, y, 0.466, 0.07, 0.07), box([0.5, 0.06, 0.05], [0, y, 0.045]), foot(0.22, y), foot(-0.22, y)]),
    // Handles at the head end, their tops where the hands rest.
    ...both((k) => [post(0.26 * k, -0.85, 0.585, 0.04, 0.47), rod([0.26 * k, -0.85, 0.47], [0.04 * k, -0.85, 0.47], 0.016, 'frame', 12), cylinder(0.02, 0.08, [0.26 * k, -0.85, 0.6], 'pad', 16, [0, 0, 90])]),
    // The pivot's post, tied to the bench, and the arm.
    beam([0.3, 0.25, 0.05], [0.3, pivot[1], pivot[2] - 0.05], 0.07),
    box([0.3, 0.06, 0.05], [0.15, 0.25, 0.045]),
    ...moving('arm', [hub(pivot), beam(pivot, end, 0.05, 0.05), hub(end, 0.03)]),
    // The stack past the head end, where the side view sees it rise.
    ...both((k) => [post(0.15 * k, -1.22, 1.3, 0.06, 0.05)]),
    box([0.36, 0.06, 0.05], [0, -1.22, 1.33]),
    box([0.42, 0.06, 0.05], [0, -1.22, 0.025]),
    box([0.07, 0.45, 0.05], [0, -0.99, 0.025]),
    ...stack([0, -1.22, 0.08], 10, [0.22, 0.16], 0.085, 1.28),
  ];
}

/**
 * The leg press's sled rides up rails at `LEG_PRESS_ANGLE` degrees; its parts are placed in the sled's
 * own frame: X across, Y out from the footplate towards the seat, Z up the footplate.
 */
const LEG_PRESS_ANGLE = -45;
const SLED_TURN: Vec3 = [LEG_PRESS_ANGLE, 0, 0];
const sledPart = (p: Vec3) => inFrame(LEG_PRESS_ANGLE, p);
/** The footplate leans back from square to the rails, so the heels stay on it with the knees bent. */
const FOOTPLATE_ANGLE = LEG_PRESS_ANGLE + 15;
const footplatePart = (p: Vec3) => inFrame(FOOTPLATE_ANGLE, p);
const FOOTPLATE_TURN: Vec3 = [FOOTPLATE_ANGLE, 0, 0];
/** Where the footplate is with the knees bent; the sled travels up the rail, away from the seat. */
const FEET_LOW: Vec3 = [0, 0.115, 1.01];
const UP_RAIL: Vec3 = [0, -Math.cos(-LEG_PRESS_ANGLE / DEG), Math.sin(-LEG_PRESS_ANGLE / DEG)];
/** A point on a rail, `t` up it from under the low feet. */
function onRail(x: number, t: number): Vec3 {
  const [, y, z] = inFrame(LEG_PRESS_ANGLE, [0, 0, -0.415], FEET_LOW);
  return [x, y + UP_RAIL[1] * t, z + UP_RAIL[2] * t];
}

/** A 45-degree leg press, in the clip's own space: a low seat, its back reclined, rails rising to -Y. */
function legPress(): PropPart[] {
  const low = onRail(0, -0.22);
  const high = onRail(0, 1.0);
  return [
    ...both((k) => {
      const x = 0.3 * k;
      const middle = onRail(x, 0.4);
      return [
        box([0.08, 2.25, 0.06], [x, -0.12, 0.03]),
        beam([x, low[1], low[2]], [x, high[1], high[2]], 0.06, 0.07, 'steel'),
        beam(onRail(x, 0.96), onRail(x, 1.04), 0.1, 0.12),
        beam([x, high[1] - 0.02, 0.05], [x, high[1] - 0.02, high[2] - 0.04], 0.08),
        beam([x, low[1] + 0.03, 0.05], [x, low[1] + 0.03, low[2]], 0.08),
        beam([x, middle[1], 0.05], [x, middle[1], middle[2] - 0.04], 0.07),
        // The seat's posts, and a handle beside it.
        beam([x * 0.6, 0.36, 0.05], [x * 0.6, 0.4, 0.21]),
        beam([x * 0.6, 0.98, 0.05], [x * 0.6, 0.9, 0.44]),
        beam([x, 0.42, 0.05], [x, 0.4, 0.39], 0.04),
        rod([x, 0.29, 0.435], [x, 0.43, 0.435], 0.017, 'pad', 16),
      ];
    }),
    box([0.7, 0.08, 0.06], [0, high[1] - 0.02, 0.03]),
    box([0.7, 0.08, 0.06], [0, 1.0, 0.03]),
    beam([0, high[1] + 0.02, high[2] - 0.08], [0, high[1] + 0.02, high[2]], 0.68, 0.06),
    beam([0, 0.3, 0.21], [0, 0.56, 0.25], 0.42, 0.05),
    beam([0, 0.59, 0.286], [0, 1.074, 0.566], 0.42, 0.05),
    // The seat, its front a little higher, and the back reclined along the spine.
    cushion([0.5, 0.44, 0.09], [0, 0.42, 0.28], [-14, 0, 0]),
    cushion([0.5, 0.82, 0.09], [0, 0.797, 0.487], [29, 0, 0]),
  ];
}

/** The leg press's sled, at the feet: a footplate facing the seat, a deck on the rails, a plate each side. */
function legPressPlate(): PropPart[] {
  return [
    box([0.78, 0.035, 0.62], footplatePart([0, 0, 0.02]), 'steel', FOOTPLATE_TURN),
    box([0.78, 0.07, 0.03], footplatePart([0, 0.03, -0.3]), 'frame', FOOTPLATE_TURN),
    box([0.74, 0.62, 0.05], sledPart([0, -0.255, -0.27]), 'frame', SLED_TURN),
    ...both((k) => [
      box([0.06, 0.06, 0.6], footplatePart([0.3 * k, -0.05, 0.02]), 'frame', FOOTPLATE_TURN),
      box([0.1, 0.5, 0.08], sledPart([0.3 * k, -0.29, -0.335]), 'steel', SLED_TURN),
      box([0.05, 0.14, 0.14], sledPart([0.39 * k, -0.38, -0.17]), 'frame', SLED_TURN),
      cylinder(0.025, 0.3, sledPart([0.56 * k, -0.38, -0.17]), 'steel', 16),
      plate(0.225, 0.05, sledPart([0.465 * k, -0.38, -0.17])),
      plate(0.16, 0.04, sledPart([0.52 * k, -0.38, -0.17])),
    ]),
  ];
}

/** A Smith machine's frame: a rail each side for the bar's carriages, uprights behind, a top and a base. */
const smithFrame = (): PropPart[] => [
  ...both((k) => [
    rod([0.62 * k, 0, 0.06], [0.62 * k, 0, 2.2], 0.016, 'steel', 12),
    post(0.69 * k, 0.12, 2.26, 0.08, 0.05),
    post(0.69 * k, -0.42, 2.26, 0.08, 0.05),
    box([0.08, 0.62, 0.06], [0.69 * k, -0.15, 2.23]),
    box([0.08, 0.9, 0.05], [0.69 * k, -0.15, 0.025]),
    box([0.11, 0.05, 0.05], [0.645 * k, 0, 2.18]),
    box([0.11, 0.05, 0.05], [0.645 * k, 0, 0.08]),
    // Safety stops below the bottom of the squat.
    box([0.08, 0.1, 0.035], [0.62 * k, 0, 0.45], 'steel'),
  ]),
  box([1.46, 0.08, 0.06], [0, 0.12, 2.23]),
  box([1.46, 0.08, 0.06], [0, -0.42, 2.23]),
  box([1.46, 0.08, 0.05], [0, -0.42, 0.025]),
];

/** The Smith machine's bar: a barbell with a carriage round each rail and its hook. */
const smithBar = (): PropPart[] => [
  ...barbell(0.225, 1.0, 0.3, [0.76, 0.81]),
  ...both((k) => [box([0.07, 0.06, 0.13], [0.62 * k, 0, 0]), rod([0.62 * k, 0.03, 0.0], [0.62 * k, 0.08, 0.035], 0.008, 'steel', 8)]),
];

export const props = {
  barbell: barbell(),
  dumbbell: dumbbell(),
  kettlebell: kettlebell(),
  bench: bench(),
  benchIncline: adjustableBench(40),
  benchUpright: adjustableBench(82),
  ezBar: ezBar(),
  cableBar: cableBar(),
  latBar: latBar(),
  ropeEnd: ropeEnd(),
  handle: handle(),
  pullupBar: pullupBar(),
  dipBar: dipBar(),
  cableTower: cableTower(),
  legExtension: legExtension(),
  roller: roller(),
  legCurlBench: legCurlBench(),
  legPress: legPress(),
  legPressPlate: legPressPlate(),
  smithFrame: smithFrame(),
  smithBar: smithBar(),
} satisfies Record<string, PropPart[]>;

export type PropName = keyof typeof props;
