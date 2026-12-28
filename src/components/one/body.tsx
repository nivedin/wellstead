import { ImageShader, Rect, Shader, Skia, type SkImage } from '@shopify/react-native-skia';
import { useEffect } from 'react';
import { ReduceMotion, useDerivedValue, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import type { AccentId } from '@/constants/accents';
import { accentMatrix } from '@/lib/one/recolor';
import type { Glow } from '@/lib/one/scenes';

import type { Picture } from './pictures';
import type { Part } from './studio/darkroom';
import type { Area } from './studio/shoot';

// Each mask's red, green and blue are three muscles, in the order of a glow.
/** How lit a place is, by whose muscle it is: `litAt`, for a shader to call. Its uniforms are `glowParts`. */
export const LIT = `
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
/** Turns the pictures' burgundy to the accent: `tinted`, for a shader to call. */
export const TINT = `
uniform float3 red;
uniform float3 green;
uniform float3 blue;
// Only what leans to burgundy is turned: a cool grey stays the grey it is.
float leans(half4 c) {
  return clamp((c.r - max(c.g, c.b)) / max(c.r, 0.001) * 20.0, 0.0, 1.0);
}
half4 tinted(half4 c) {
  float3 rgb = float3(dot(red, c.rgb), dot(green, c.rgb), dot(blue, c.rgb));
  return half4(clamp(mix(c.rgb, rgb, leans(c)), 0.0, c.a), c.a);
}`;

export const make = (code: string) => {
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

/** One picture turning into the next, its muscles lit already. The plates may be sliding over the first, in one `area` of it. */
const turning = make(`uniform shader was;
uniform shader now;
uniform shader plates;
uniform float4 area;
uniform float turned;
uniform float heat;${TINT}
half4 main(float2 p) {
  half4 c = now.eval(p);
  if (turned < 1.0) {
    half4 b = was.eval(p);
    float2 inside = min(p - area.xy, area.zw - p);
    float over = clamp(min(inside.x, inside.y) / 16.0, 0.0, 1.0);
    if (over > 0.0) b = mix(b, plates.eval(p), over);
    c = mix(b, c, turned);
  }
  c.rgb *= 1.0 + leans(c) * max(heat - 1.0, 0.0);
  return tinted(c);
}`);

export const tintOf = (accent: AccentId) => {
  const m = accentMatrix(accent);
  return { red: m.slice(0, 3), green: m.slice(3, 6), blue: m.slice(6, 9) };
};

/** The same, into which another accent's melts when it's chosen. */
export function useTint(accent: AccentId): SharedValue<ReturnType<typeof tintOf>> {
  const from = useSharedValue(tintOf(accent));
  const to = useSharedValue(tintOf(accent));
  const turned = useSharedValue(1);
  const now = useDerivedValue(() => {
    const [a, b, t] = [from.get(), to.get(), turned.get()];
    const mix = (x: number[], y: number[]) => x.map((v, i) => v + (y[i] - v) * t);
    return { red: mix(a.red, b.red), green: mix(a.green, b.green), blue: mix(a.blue, b.blue) };
  });
  useEffect(() => {
    from.set(now.get());
    to.set(tintOf(accent));
    turned.set(0);
    turned.set(withTiming(1, { duration: 260, reduceMotion: ReduceMotion.Never }));
  }, [accent, from, to, turned, now]);
  return now as SharedValue<ReturnType<typeof tintOf>>;
}

export const glowParts = (glow: Glow) => {
  'worklet';
  return { glow0: glow.slice(0, 3), glow1: glow.slice(3, 6), glow2: glow.slice(6, 9), glow3: glow.slice(9, 12) };
};

export const Layer = ({ image, on }: { image: SkImage | SharedValue<SkImage>; on: Picture['to'] }) => (
  <ImageShader image={image} {...on} fit="fill" tx="clamp" ty="clamp" />
);

/** A picture whose muscles are lit already, in the accent. */
export function Tinted({
  image,
  on,
  accent,
}: {
  image: SkImage | SharedValue<SkImage>;
  on: Picture['to'];
  accent: AccentId;
}) {
  return (
    <Rect {...on}>
      <Shader source={plain} uniforms={tintOf(accent)}>
        <Layer image={image} on={on} />
      </Shader>
    </Rect>
  );
}

type PrintProps = {
  was: SharedValue<SkImage>;
  now: SharedValue<SkImage>;
  /** How far the first has turned into the second, and how much its muscles are lit, flaring past 1. */
  turned: SharedValue<number>;
  heat: SharedValue<number>;
  part: Part;
  /** The plates on the move over the first, and where; null while they aren't. */
  plates?: SharedValue<SkImage | null>;
  area?: Area;
  accent: AccentId;
};

/** Part of a picture drawn on the phone, in the accent. */
export function Print({ was, now, turned, heat, part: { clip, on }, plates, area, accent }: PrintProps) {
  const tint = tintOf(accent);
  const uniforms = useDerivedValue(() => ({
    ...tint,
    turned: turned.get(),
    heat: heat.get(),
    area: area && plates?.get() ? [area.x, area.y, area.x + area.width, area.y + area.height] : [0, 0, 0, 0],
  }));
  const over = useDerivedValue(() => plates?.get() ?? was.get());
  return (
    <Rect {...clip}>
      <Shader source={turning} uniforms={uniforms}>
        <Layer image={was} on={on} />
        <Layer image={now} on={on} />
        <Layer image={over} on={area ?? on} />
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
