import type { Vec3 } from './pose';

/**
 * The equipment, each piece a list of simple shapes in its own space (Blender's: Z up): a cylinder
 * along X of `[radius, length]` with `sides` round it, or a box of `[x, y, z]`, each turned by `turn`
 * degrees (XYZ) about its own middle.
 */
export type PropPart =
  | { kind: 'cylinder'; size: readonly [number, number]; at: Vec3; material: PropMaterial; sides: number; turn?: Vec3 }
  | { kind: 'box'; size: Vec3; at: Vec3; material: PropMaterial; turn?: Vec3 };

export type PropMaterial = 'steel' | 'iron' | 'pad';

const cylinder = (r: number, length: number, at: Vec3 = [0, 0, 0], material: PropMaterial = 'steel', sides = 32, turn?: Vec3): PropPart => ({
  kind: 'cylinder',
  size: [r, length],
  at,
  material,
  sides,
  ...(turn && { turn }),
});

const box = (size: Vec3, at: Vec3, material: PropMaterial, turn?: Vec3): PropPart => ({ kind: 'box', size, at, material, ...(turn && { turn }) });

function barbell(plate = 0.225, half = 1.1, sleeve = 0.42, plateAt = [0.74, 0.795]): PropPart[] {
  const parts = [cylinder(0.014, half * 2)];
  for (const k of [1, -1]) {
    parts.push(cylinder(0.025, sleeve, [(half - sleeve / 2) * k, 0, 0]));
    parts.push(cylinder(0.035, 0.03, [(plateAt[0] - 0.05) * k, 0, 0]));
    for (const x of plateAt) parts.push(cylinder(plate, 0.045, [x * k, 0, 0], 'iron', 48));
  }
  return parts;
}

function dumbbell(): PropPart[] {
  return [cylinder(0.016, 0.15), ...[1, -1].map((k) => cylinder(0.058, 0.06, [0.105 * k, 0, 0], 'iron', 6))];
}

/**
 * A bench with its seat towards -Y and its back pad hinged at the seat's end, raised `back` degrees:
 * 0 is flat. Pads are 0.08 thick, their tops 0.45 up.
 */
function bench(back = 0): PropPart[] {
  if (back === 0) {
    const parts = [box([0.3, 1.2, 0.08], [0, 0, 0.41], 'pad'), box([0.08, 1.0, 0.04], [0, 0, 0.35], 'steel')];
    for (const y of [-0.51, 0.51]) {
      parts.push(box([0.06, 0.06, 0.33], [0, y, 0.17], 'steel'));
      parts.push(box([0.4, 0.06, 0.03], [0, y, 0.015], 'steel'));
    }
    return parts;
  }
  const a = (back * Math.PI) / 180;
  const pad = 0.8;
  const hinge: Vec3 = [0, -0.08, 0.45];
  // The back pad's middle, half its length up the slope from the hinge, its top surface on the slope.
  const middle: Vec3 = [0, hinge[1] + (pad / 2) * Math.cos(a) + 0.04 * Math.sin(a), hinge[2] + (pad / 2) * Math.sin(a) - 0.04 * Math.cos(a)];
  return [
    box([0.3, 0.42, 0.08], [0, -0.3, 0.41], 'pad'),
    box([0.3, pad, 0.08], middle, 'pad', [back, 0, 0]),
    box([0.08, 1.1, 0.04], [0, 0.0, 0.02], 'steel'),
    box([0.06, 0.06, 0.37], [0, -0.3, 0.185], 'steel'),
    // A strut from the floor to under the back pad's middle.
    box([0.05, 0.05, middle[2] - 0.05], [0, middle[1], (middle[2] - 0.05) / 2], 'steel'),
    box([0.4, 0.06, 0.03], [0, -0.5, 0.015], 'steel'),
    box([0.4, 0.06, 0.03], [0, 0.5, 0.015], 'steel'),
  ];
}

/** An EZ bar: shorter, lighter plates. Its bends aren't drawn. */
const ezBar = () => barbell(0.16, 0.65, 0.24, [0.44, 0.48]);

/** A straight cable bar, the cable meeting its middle. */
const cableBar = (): PropPart[] => [cylinder(0.014, 0.5), cylinder(0.022, 0.04), ...[1, -1].map((k) => cylinder(0.02, 0.12, [0.19 * k, 0, 0], 'pad'))];

/** A wide lat bar, its ends padded. */
const latBar = (): PropPart[] => [cylinder(0.014, 1.2), cylinder(0.022, 0.04), ...[1, -1].map((k) => cylinder(0.02, 0.2, [0.46 * k, 0, 0], 'pad'))];

/** A rope's end, or a short grip: one per hand, along its own X. */
const ropeEnd = (): PropPart[] => [cylinder(0.017, 0.13, [0, 0, 0], 'pad', 12), cylinder(0.026, 0.03, [0.075, 0, 0], 'pad', 12)];
const handle = (): PropPart[] => [cylinder(0.016, 0.14, [0, 0, 0], 'pad', 16), ...[1, -1].map((k) => box([0.012, 0.03, 0.09], [0.075 * k, 0, 0.035], 'steel'))];

/** A pull-up bar at its middle, posts to the floor. */
const pullupBar = (height = 2.3): PropPart[] => [
  cylinder(0.016, 1.4),
  ...[1, -1].flatMap((k) => [box([0.06, 0.06, height], [0.72 * k, 0, -height / 2], 'steel'), box([0.06, 0.6, 0.04], [0.72 * k, 0, -height + 0.02], 'steel')]),
];

/** One parallel dip bar along its X, at its middle, standing on two posts. */
const dipBar = (height = 1.25): PropPart[] => [cylinder(0.02, 0.62), ...[1, -1].map((k) => box([0.05, 0.05, height], [0.28 * k, 0, -height / 2], 'steel'))];

/** A cable column standing at its foot, an arm at its top reaching 0.3 towards +Y; pulleys are drawn with their cables. */
const cableTower = (): PropPart[] => [
  box([0.16, 0.16, 2.35], [0, 0, 1.175], 'steel'),
  box([0.3, 0.14, 0.9], [0, -0.12, 0.5], 'iron'),
  box([0.5, 0.5, 0.04], [0, 0, 0.02], 'steel'),
  box([0.08, 0.34, 0.08], [0, 0.17, 2.31], 'steel'),
];

/** A leg extension: seat 0.5 up facing -Y, back pad behind, a post under the knees. */
const legExtension = (): PropPart[] => [
  box([0.42, 0.45, 0.09], [0, 0.02, 0.495], 'pad'),
  box([0.42, 0.08, 0.6], [0, 0.29, 0.86], 'pad', [-12, 0, 0]),
  box([0.08, 0.08, 0.45], [0, 0.05, 0.225], 'steel'),
  box([0.6, 0.9, 0.04], [0, 0.05, 0.02], 'steel'),
  box([0.08, 0.08, 0.5], [0, -0.28, 0.25], 'steel'),
  ...[1, -1].map((k) => cylinder(0.016, 0.16, [0.28 * k, -0.05, 0.56], 'pad', 16, [0, 0, 90])),
];

/** A roller pad, across X. */
const roller = (): PropPart[] => [cylinder(0.055, 0.42, [0, 0, 0], 'pad', 24), cylinder(0.012, 0.5)];

/** A lying leg curl bench: the pad along Y, its top 0.62 up, the knees' end at +Y. */
const legCurlBench = (): PropPart[] => [
  box([0.36, 1.3, 0.09], [0, -0.25, 0.575], 'pad'),
  ...[-0.75, 0.25].map((y) => box([0.07, 0.07, 0.53], [0, y, 0.265], 'steel')),
  box([0.5, 1.4, 0.04], [0, -0.25, 0.02], 'steel'),
  ...[1, -1].map((k) => cylinder(0.016, 0.16, [0.26 * k, -0.85, 0.6], 'pad', 16, [0, 0, 90])),
];

/** A leg press: a seat and a back reclined 45 degrees, rails rising towards -Y for the sled. */
const legPress = (): PropPart[] => [
  box([0.5, 0.45, 0.1], [0, 0.15, 0.35], 'pad', [-10, 0, 0]),
  box([0.5, 0.7, 0.1], [0, 0.55, 0.62], 'pad', [-45, 0, 0]),
  box([0.7, 2.2, 0.05], [0, -0.3, 0.025], 'steel'),
  ...[1, -1].map((k) => box([0.06, 1.5, 0.06], [0.38 * k, -0.75, 0.75], 'steel', [-38, 0, 0])),
  box([0.08, 0.08, 0.3], [0, 0.2, 0.15], 'steel'),
];

/** The leg press's sled: a footplate, tilted to face the seat. */
const legPressPlate = (): PropPart[] => [box([0.7, 0.05, 0.55], [0, 0, 0], 'steel', [-38, 0, 0]), box([0.85, 0.3, 0.08], [0, -0.17, 0], 'iron', [-38, 0, 0])];

/** A Smith machine's frame: two rails the bar rides on, a top and a base. */
const smithFrame = (): PropPart[] => [
  ...[1, -1].map((k) => box([0.06, 0.06, 2.2], [0.62 * k, 0, 1.1], 'steel')),
  box([1.4, 0.08, 0.08], [0, 0, 2.2], 'steel'),
  box([1.4, 0.9, 0.04], [0, 0, 0.02], 'steel'),
];

export const props = {
  barbell: barbell(),
  dumbbell: dumbbell(),
  bench: bench(),
  benchIncline: bench(40),
  benchUpright: bench(82),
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
} satisfies Record<string, PropPart[]>;

export type PropName = keyof typeof props;

/** Linear colours, lit as the body is. */
export const propColors: Record<PropMaterial, Vec3> = {
  steel: [0.55, 0.56, 0.58],
  iron: [0.06, 0.06, 0.07],
  pad: [0.03, 0.03, 0.035],
};
