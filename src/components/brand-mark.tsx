import { Canvas, Group, Paint, Path, Shadow } from '@shopify/react-native-skia';
import { PixelRatio } from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

/** The units the mark is drawn in: its box, 1656.25 × 1000. */
export const WIDTH = 1656.25;
/** The mark's width over its height. */
export const MARK_ASPECT = WIDTH / 1000;

/**
 * The app icon's W, flat: four slabs, down, up, down, up, each laid over the last and cut back where the next
 * passes over it. Two cuts of one drawing (`assets/brand/`), by how many pixels tall it's drawn: the main cut
 * from 24 up, and under that the small cut, whose wider laps stay open where the main cut's would close.
 */
export const MAIN = [
  'M9.35,37.39 A30.09,30.09 0 0 1 38.54,0 L289.01,0 A30.09,30.09 0 0 1 318.2,22.79 L442.29,519.14 A30.09,30.09 0 0 1 442.29,533.74 L331.42,977.21 A30.09,30.09 0 0 1 302.23,1000 L273.49,1000 A30.09,30.09 0 0 1 244.3,977.21 Z',
  'M444.79,1000 A30.09,30.09 0 0 1 415.6,962.61 L588.05,272.79 A30.09,30.09 0 0 1 617.24,250 L645.98,250 A30.09,30.09 0 0 1 675.17,272.79 L786.04,716.26 A30.09,30.09 0 0 1 786.04,730.86 L724.45,977.21 A30.09,30.09 0 0 1 695.26,1000 Z',
  'M759.35,287.39 A30.09,30.09 0 0 1 788.54,250 L1039.01,250 A30.09,30.09 0 0 1 1068.2,272.79 L1129.79,519.14 A30.09,30.09 0 0 1 1129.79,533.74 L1018.92,977.21 A30.09,30.09 0 0 1 989.73,1000 L960.99,1000 A30.09,30.09 0 0 1 931.8,977.21 Z',
  'M1338.05,22.79 A30.09,30.09 0 0 1 1367.24,0 L1617.71,0 A30.09,30.09 0 0 1 1646.9,37.39 L1411.95,977.21 A30.09,30.09 0 0 1 1382.76,1000 L1132.29,1000 A30.09,30.09 0 0 1 1103.1,962.61 Z',
];
const SMALL = [
  'M7.01,28.04 A22.57,22.57 0 0 1 28.91,0 L294.88,0 A22.57,22.57 0 0 1 316.77,17.1 L429.32,467.28 A22.57,22.57 0 0 1 429.32,478.23 L303.15,982.9 A22.57,22.57 0 0 1 281.26,1000 L267.62,1000 A22.57,22.57 0 0 1 245.73,982.9 Z',
  'M435.16,1000 A22.57,22.57 0 0 1 413.26,971.96 L589.48,267.1 A22.57,22.57 0 0 1 611.37,250 L625.01,250 A22.57,22.57 0 0 1 646.9,267.1 L773.07,771.77 A22.57,22.57 0 0 1 773.07,782.72 L723.02,982.9 A22.57,22.57 0 0 1 701.13,1000 Z',
  'M757.01,278.04 A22.57,22.57 0 0 1 778.91,250 L1044.88,250 A22.57,22.57 0 0 1 1066.77,267.1 L1116.82,467.28 A22.57,22.57 0 0 1 1116.82,478.23 L990.65,982.9 A22.57,22.57 0 0 1 968.76,1000 L955.12,1000 A22.57,22.57 0 0 1 933.23,982.9 Z',
  'M1339.48,17.1 A22.57,22.57 0 0 1 1361.37,0 L1627.34,0 A22.57,22.57 0 0 1 1649.24,28.04 L1410.52,982.9 A22.57,22.57 0 0 1 1388.63,1000 L1122.66,1000 A22.57,22.57 0 0 1 1100.76,971.96 Z',
];
/** Below this many pixels tall the small cut is drawn. */
const SMALL_BELOW = 24;
/** How strong a slab is before its rep comes up. */
const FAINT = 0.28;

type Props = {
  /** How wide it's drawn: `MARK_ASPECT` times its height. */
  size: number;
  color: string;
  /** 0 to 1: the slabs come up from faint one after another, the reps in order. Whole when left out. */
  reps?: SharedValue<number>;
  /** A soft shadow under it, as text has one, so it reads over a light photo: `blur` and `dy` in points. */
  shadow?: { color: string; blur: number; dy: number };
};

/** The app's mark at any size, in one colour. */
export function BrandMark({ size, color, reps, shadow }: Props) {
  const height = size / MARK_ASPECT;
  const pixels = PixelRatio.get();
  const slabs = height * pixels >= SMALL_BELOW ? MAIN : SMALL;
  // The slabs reach the box's top and bottom: a pixel to spare all round, so the canvas's edges landing on
  // whole pixels never shave the points; with a shadow, room for all of it. The margin takes it back out of
  // the layout.
  const bleed = shadow ? Math.ceil(shadow.blur * 3 + Math.abs(shadow.dy)) : 1 / pixels;
  const drawing = (
    <Group transform={[{ translateX: bleed }, { translateY: bleed }, { scale: size / WIDTH }]}>
      {slabs.map((path, index) => (
        <Slab key={index} path={path} index={index} color={color} reps={reps} />
      ))}
    </Group>
  );
  return (
    <Canvas style={{ width: size + bleed * 2, height: height + bleed * 2, margin: -bleed }}>
      {shadow ? (
        // Drawn as a layer, so the shadow is measured in points, not in the drawing's own units.
        <Group
          layer={
            <Paint>
              <Shadow dx={0} dy={shadow.dy} blur={shadow.blur} color={shadow.color} />
            </Paint>
          }>
          {drawing}
        </Group>
      ) : (
        drawing
      )}
    </Canvas>
  );
}

/** One slab: each takes the 0.4 of `reps` from 0.2 after the one before, so they overlap as they come up. */
function Slab({
  path,
  index,
  color,
  reps,
}: {
  path: string;
  index: number;
  color: string;
  reps?: SharedValue<number>;
}) {
  const opacity = useDerivedValue(() => {
    if (!reps) return 1;
    const up = Math.min(1, Math.max(0, (reps.get() - index * 0.2) / 0.4));
    return FAINT + (1 - FAINT) * up;
  });
  return <Path path={path} color={color} opacity={opacity} />;
}
