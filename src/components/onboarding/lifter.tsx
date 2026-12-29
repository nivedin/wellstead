import { Rect, Shader } from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { glowParts, Layer, LIT, make, TINT } from '@/components/one/body';
import { usePictures, type Picture, type Side } from '@/components/one/pictures';
import { useBeat } from '@/components/one/scene';
import * as art from '@/components/tabs/art';
import type { Tint } from '@/lib/one/recolor';
import type { Glow } from '@/lib/one/scenes';
import type { Under } from '@/lib/tabs/under';

/** The body, its muscles lit, going out to the page towards its foot. */
const body = make(`uniform shader plain;
uniform shader lit;
uniform float2 fade;${LIT}${TINT}
half4 main(float2 p) {
  half4 c = tinted(mix(plain.eval(p), lit.eval(p), litAt(p)));
  return c * clamp((fade.y - p.y) / (fade.y - fade.x), 0.0, 1.0);
}`);

/** The bar over the lifter's hands. It ends softly where its picture does. */
const bar = make(`uniform shader held;
uniform float2 ends;${TINT}
half4 main(float2 p) {
  return tinted(held.eval(p)) * clamp(min(p.x - ends.x, ends.y - p.x) / 26.0, 0.0, 1.0);
}`);

const sideOf = (dark: boolean): Side => (dark ? art.dark : art.light);
const bodyOf = (view: Under) => [0, 1].map((i) => `under-${view}-${i}`);
const barOf = (view: Under) => [`bar-${view}-bare`];
const masksOf = (view: Under) => [0, 1, 2, 3].map((i) => `under-${view}-${i}`);

/** The pictures of someone holding a bar, to have them ahead. */
export const picturesOf = (view: Under, dark: boolean): { side: Side; names: string[] }[] => [
  { side: sideOf(dark), names: [...bodyOf(view), ...barOf(view)] },
  { side: art.mask, names: masksOf(view) },
];

/** What changes while it's looked at, where it does: how much of the glow shows, the accent's turn, and where the foot goes out. */
type Live = {
  heat: SharedValue<number>;
  tint: SharedValue<Tint>;
  fade: SharedValue<readonly [number, number]>;
};

/** Someone holding a bar overhead, or squatting with it. */
export function Lifter({ dark, view, glow, live }: { dark: boolean; view: Under; glow: Glow; live: Live }) {
  const pictures = usePictures(sideOf(dark), bodyOf(view));
  const where = usePictures(art.mask, masksOf(view));
  const held = usePictures(sideOf(dark), barOf(view))?.[0];
  if (!pictures || !where || !held) return null;
  return (
    <>
      <Body pictures={pictures} where={where} glow={glow} live={live} />
      <Bar held={held} tint={live.tint} />
    </>
  );
}

function Body({ pictures, where, glow, live }: { pictures: Picture[]; where: Picture[]; glow: Glow; live: Live }) {
  const beat = useBeat();
  const uniforms = useDerivedValue(() => {
    beat.get();
    const heat = live.heat.get();
    return { ...live.tint.get(), ...glowParts(glow.map((v) => v * heat)), fade: [...live.fade.get()] };
  });
  const on = pictures[0].to;
  return (
    <Rect {...on}>
      <Shader source={body} uniforms={uniforms}>
        {[...pictures, ...where].map(({ image }, i) => (
          <Layer key={i} image={image} on={on} />
        ))}
      </Shader>
    </Rect>
  );
}

function Bar({ held: { image, to }, tint }: { held: Picture; tint: Live['tint'] }) {
  const beat = useBeat();
  const ends = [to.x, to.x + to.width];
  const uniforms = useDerivedValue(() => (beat.get(), { ...tint.get(), ends }));
  return (
    <Rect {...to}>
      <Shader source={bar} uniforms={uniforms}>
        <Layer image={image} on={to} />
      </Shader>
    </Rect>
  );
}
