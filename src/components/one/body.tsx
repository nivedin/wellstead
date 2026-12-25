import { ImageShader, Rect, Shader, Skia, type SkImage } from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import type { AccentId } from '@/constants/accents';
import { accentMatrix } from '@/lib/one/recolor';
import type { Glow } from '@/lib/one/scenes';

import type { Picture } from './pictures';

// Each mask's red, green and blue are three muscles, in the order of a glow.
const LIT = `
uniform float3 glow0;
uniform float3 glow1;
uniform float3 glow2;
uniform float3 glow3;
uniform shader mask0;
uniform shader mask1;
uniform shader mask2;
uniform shader mask3;
float litAt(float2 p) {
  return clamp(dot(mask0.eval(p).rgb, glow0) + dot(mask1.eval(p).rgb, glow1)
    + dot(mask2.eval(p).rgb, glow2) + dot(mask3.eval(p).rgb, glow3), 0.0, 1.0);
}`;
const TINT = `
uniform float3 red;
uniform float3 green;
uniform float3 blue;
// Only what leans to burgundy is turned: a cool grey stays the grey it is.
half4 tinted(half4 c) {
  float3 rgb = float3(dot(red, c.rgb), dot(green, c.rgb), dot(blue, c.rgb));
  float leans = clamp((c.r - max(c.g, c.b)) / max(c.r, 0.001) * 20.0, 0.0, 1.0);
  return half4(clamp(mix(c.rgb, rgb, leans), 0.0, c.a), c.a);
}`;

const make = (code: string) => {
  const effect = Skia.RuntimeEffect.Make(code);
  if (!effect) throw new Error("One at a Time's shader didn't compile");
  return effect;
};

/** The body with its muscles lit by their masks. */
const standing = make(`uniform shader plain;
uniform shader lit;
uniform float heat;${LIT}${TINT}
half4 main(float2 p) {
  float on = litAt(p);
  half4 c = mix(plain.eval(p), lit.eval(p), on * min(heat, 1.0));
  c.rgb *= 1.0 + on * max(heat - 1.0, 0.0);
  return tinted(c);
}`);

/** The same, in cold light and in the hot bar's. */
const seated = make(`uniform shader plain;
uniform shader lit;
uniform shader hotPlain;
uniform shader hotLit;
uniform float heat;${LIT}${TINT}
half4 main(float2 p) {
  float on = litAt(p);
  return tinted(mix(mix(plain.eval(p), lit.eval(p), on), mix(hotPlain.eval(p), hotLit.eval(p), on), heat));
}`);

/** A pose with its muscles lit already. */
const posed = make(`uniform shader plain;
uniform shader lit;
uniform float heat;${TINT}
half4 main(float2 p) {
  half4 c = plain.eval(p);
  half4 l = lit.eval(p);
  // Only what differs flares: the muscles, not the floor.
  float on = clamp(distance(c.rgb, l.rgb) * 4.0, 0.0, 1.0);
  c = mix(c, l, min(heat, 1.0));
  c.rgb *= 1.0 + on * max(heat - 1.0, 0.0);
  return tinted(c);
}`);

/** One picture as it is. */
const plain = make(`uniform shader plain;${TINT}
half4 main(float2 p) {
  return tinted(plain.eval(p));
}`);

const tintOf = (accent: AccentId) => {
  const m = accentMatrix(accent);
  return { red: m.slice(0, 3), green: m.slice(3, 6), blue: m.slice(6, 9) };
};
const glowParts = (glow: Glow) => ({
  glow0: glow.slice(0, 3),
  glow1: glow.slice(3, 6),
  glow2: glow.slice(6, 9),
  glow3: glow.slice(9, 12),
});

const Layer = ({ image, on }: { image: SkImage | SharedValue<SkImage>; on: Picture['to'] }) => (
  <ImageShader image={image} {...on} fit="fill" tx="clamp" ty="clamp" />
);

/** A picture whose muscles are lit already, in the accent. */
export function Tinted({ image, on, accent }: { image: SharedValue<SkImage>; on: Picture['to']; accent: AccentId }) {
  return (
    <Rect {...on}>
      <Shader source={plain} uniforms={tintOf(accent)}>
        <Layer image={image} on={on} />
      </Shader>
    </Rect>
  );
}

type Props = {
  /** Without its muscles lit, and with: twice for the rest, first in cold light and then in the hot bar's. */
  pictures: Picture[];
  /** Where each muscle is; none for a pose with its own lit already. */
  masks: Picture[];
  glow: Glow;
  /** How much of the glow shows, flaring past 1; or at the rest, how hot the bar is. */
  heat: SharedValue<number>;
  accent: AccentId;
};

/** The body, its muscles lit in the accent. */
export function Body({ pictures, masks, glow, heat, accent }: Props) {
  const on = pictures[0].to;
  const still = { ...tintOf(accent), ...(masks.length > 0 ? glowParts(glow) : {}) };
  // In steps, so it isn't drawn again for a change no one could see.
  const level = useDerivedValue(() => Math.round(heat.get() * 200) / 200);
  const uniforms = useDerivedValue(() => ({ ...still, heat: level.get() }));
  return (
    <Rect {...on}>
      <Shader source={masks.length === 0 ? posed : pictures.length === 4 ? seated : standing} uniforms={uniforms}>
        {[...pictures, ...masks].map(({ image }, i) => (
          <Layer key={i} image={image} on={on} />
        ))}
      </Shader>
    </Rect>
  );
}
