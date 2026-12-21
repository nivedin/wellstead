import type { Vec3 } from './clips';

/**
 * The equipment, each piece a list of simple shapes in its own space (Blender's: Z up): a cylinder
 * along X of `[radius, length]` with `sides` round it, or a box of `[x, y, z]`.
 */
export type PropPart =
  | { kind: 'cylinder'; size: readonly [number, number]; at: Vec3; material: PropMaterial; sides: number }
  | { kind: 'box'; size: Vec3; at: Vec3; material: PropMaterial };

export type PropMaterial = 'steel' | 'iron' | 'pad';
export type PropName = 'barbell' | 'dumbbell' | 'bench';

const cylinder = (r: number, length: number, at: Vec3 = [0, 0, 0], material: PropMaterial = 'steel', sides = 32): PropPart => ({
  kind: 'cylinder',
  size: [r, length],
  at,
  material,
  sides,
});

const box = (size: Vec3, at: Vec3, material: PropMaterial): PropPart => ({ kind: 'box', size, at, material });

function barbell(plate = 0.225): PropPart[] {
  const parts = [cylinder(0.014, 2.2)];
  for (const k of [1, -1]) {
    parts.push(cylinder(0.025, 0.42, [0.89 * k, 0, 0]));
    parts.push(cylinder(0.035, 0.03, [0.69 * k, 0, 0]));
    for (const x of [0.74, 0.795]) parts.push(cylinder(plate, 0.045, [x * k, 0, 0], 'iron', 48));
  }
  return parts;
}

function dumbbell(): PropPart[] {
  return [cylinder(0.016, 0.15), ...[1, -1].map((k) => cylinder(0.058, 0.06, [0.105 * k, 0, 0], 'iron', 6))];
}

/** A flat bench, its pad along Y, standing on the floor. */
function bench(): PropPart[] {
  const parts = [box([0.3, 1.2, 0.08], [0, 0, 0.41], 'pad'), box([0.08, 1.0, 0.04], [0, 0, 0.35], 'steel')];
  for (const y of [-0.51, 0.51]) {
    parts.push(box([0.06, 0.06, 0.33], [0, y, 0.17], 'steel'));
    parts.push(box([0.4, 0.06, 0.03], [0, y, 0.015], 'steel'));
  }
  return parts;
}

export const props: Record<PropName, PropPart[]> = { barbell: barbell(), dumbbell: dumbbell(), bench: bench() };

/** Linear colours, lit as the body is. */
export const propColors: Record<PropMaterial, Vec3> = {
  steel: [0.55, 0.56, 0.58],
  iron: [0.06, 0.06, 0.07],
  pad: [0.03, 0.03, 0.035],
};
