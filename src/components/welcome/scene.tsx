import {
  BlendMode,
  Canvas,
  createPicture,
  FilterMode,
  MipmapMode,
  Picture as Drawing,
  Skia,
  TileMode,
  type SkCanvas,
  type SkShader,
} from '@shopify/react-native-skia';
import { useEffect } from 'react';
import { PixelRatio, StyleSheet } from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

import { MAIN, MARK_ASPECT, WIDTH } from '@/components/brand-mark';
import { make } from '@/components/one/body';
import { camera, spot, STAGE } from '@/lib/one/camera';
import { splash } from '@/lib/splash';
import type { WelcomeFit } from '@/lib/welcome/fit';
import { GLOWS, opening } from '@/lib/welcome/opening';
import { between, flare, hang, lifted, PULL } from '@/lib/welcome/pull';

import { barsAt, floorsAt, held } from './art';
import type { Pictures, Shown } from './pictures';

/** The room as `scripts/one/welcome.py` takes it. */
const ROOM = camera({ eye: [0, 7.4945, 1.2879], look: [0, 0, 1], fov: 43.5094, shift: [0, 0.05687] });
/** How far down the stage the hands are in each picture, and the feet. */
const HANDS = held.map(([y, z]) => spot(ROOM, 0, y, z).y);
const FEET = spot(ROOM, 0, 0, 0).y;
/** How far up the bar is in each picture of the floor, and of the bar. */
const FLOORS = floorsAt.map(lifted);
const BARS = barsAt.map(lifted);
/** Where the logo is on the stage: its top left, and how wide. */
const LOGO = { x: 55, y: 80, width: 280 };

/** What the dark at the head and the foot of the stage leaves of the light, the words `lower` than they are on the stage. */
const DUSK = `
uniform float lower;
float dusk(float y) {
  float w = y - lower;
  return clamp(y / 110.0, 0.0, 1.0) * (1.0 - 0.42 * clamp((w - 506.0) / 68.0, 0.0, 1.0)
    - 0.18 * clamp((w - 574.0) / 101.0, 0.0, 1.0) - 0.24 * clamp((w - 675.0) / 135.0, 0.0, 1.0)
    - 0.16 * clamp((w - 810.0) / 34.0, 0.0, 1.0));
}`;

/**
 * The room, its floor as it is with the bar this far up, and the logo's light in the air. They're kept as their square
 * roots. A grain too fine to see breaks up the steps of dark a screen has.
 */
const room = make(`uniform shader room;
uniform shader was;
uniform shader now;
uniform shader glow;
uniform float4 floorAt;
uniform float2 sides;
uniform float turned;
uniform float lamp;
uniform float bright;
uniform float pixels;${DUSK}
float3 deep(half4 c) {
  float3 v = float3(c.rgb);
  return v * v;
}
half4 main(float2 p) {
  float3 c = deep(room.eval(p));
  float2 within = min(p - floorAt.xy, floorAt.zw - p);
  float over = smoothstep(0.0, 26.0, min(within.x, within.y));
  if (over > 0.0) c = mix(c, mix(deep(was.eval(p)), deep(now.eval(p)), turned), over);
  c *= lamp * dusk(p.y) * smoothstep(0.0, 70.0, min(p.x - sides.x, sides.y - p.x));
  c = 1.0 - (1.0 - c) * (1.0 - deep(glow.eval(p)) * bright);
  float2 q = floor(p * pixels);
  c += (fract(52.9829189 * fract(dot(q, float2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  return half4(half3(clamp(c, 0.0, 1.0)), 1.0);
}`);

/** The lifter, as lit as the room, and what works a little more as they lock out. */
const lifter = make(`uniform shader them;
uniform float lamp;
uniform float flares;${DUSK}
half4 main(float2 p) {
  half4 c = them.eval(p);
  float works = clamp((c.r - max(c.g, c.b)) / max(c.r, 0.001) * 3.0 - 0.6, 0.0, 1.0);
  c.rgb = min(c.rgb * half(lamp * dusk(p.y) * (1.0 + works * flares)), half3(c.a));
  return c;
}`);

/** The bar, between two heights it was taken at. It bends from the hands to the plates, and from there it's straight. */
const bar = make(`uniform shader was;
uniform shader now;
uniform float turned;
uniform float hangs;
uniform float lamp;${DUSK}
half4 main(float2 p) {
  float out2 = max(0.0, abs(p.x - 195.0) - 40.0);
  float down = out2 < 54.0 ? out2 * out2 / 108.0 : out2 - 27.0;
  float2 q = float2(p.x, p.y - hangs * down / 41.0);
  half4 c = mix(was.eval(q), now.eval(q), half(turned));
  c.rgb *= half(lamp * dusk(p.y));
  return c;
}`);

const W = MAIN.map((d) => Skia.Path.MakeFromSVGString(d)!);
const ink = Skia.Paint();
ink.setAntiAlias(true);
const lit = Skia.Paint();
const glass = Skia.Paint();
const cover = Skia.Paint();
cover.setColor(Skia.Color(splash.color));
const mote = Skia.Paint();
mote.setAntiAlias(true);
mote.setBlendMode(BlendMode.Plus);

/** What floats in the lamp's light: where each speck starts, how it drifts, and how near it is. */
const MOTES = Array.from({ length: 34 }, (_, i) => {
  const of = (n: number) => {
    const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  return { x: 10 + 370 * of(1), y: 500 * of(2), near: of(3) ** 2, up: 2.4 + 5 * of(4), sway: 6 + 10 * of(5), turn: 6.283 * of(6) };
});
/** How far they rise before they start again. */
const RISES = 500;

function drawMotes(canvas: SkCanvas, seconds: number, light: number) {
  'worklet';
  for (const { x, y, near, up, sway, turn } of MOTES) {
    const v = (((y - seconds * up) % RISES) + RISES) % RISES;
    const h = x + sway * Math.sin(seconds * 0.22 + turn);
    // They show in the logo's light: less the further from it, and not at the ends of their way.
    const far = Math.hypot((h - STAGE.width / 2) / 190, (v - 150) / 260);
    const alpha = light * Math.max(0, 1 - far) * Math.min(1, v / 60, (RISES - v) / 60) * (0.1 + 0.34 * near);
    if (alpha < 0.012) continue;
    mote.setColor(Float32Array.of(1, 0.86, 0.86, alpha));
    canvas.drawCircle(h, v + 40, 0.45 + 0.75 * near, mote);
  }
}

/** A picture where it goes, for a shader to read, `down` a little. */
function placed({ image, x, y, width, height }: Shown, down = 0): SkShader {
  'worklet';
  const at = Skia.Matrix()
    .translate(x, y + down)
    .scale(width / image.width(), height / image.height());
  return image.makeShaderOptions(TileMode.Decal, TileMode.Decal, FilterMode.Linear, MipmapMode.None, at);
}

type Moves = {
  /** Milliseconds since the splash screen let go. */
  clock: SharedValue<number>;
  /** Which picture of the lift it is, and how many milliseconds since it got to the top. */
  lift: SharedValue<number>;
  since: SharedValue<number>;
  /** 0 to 1 and back, as they breathe, and the seconds the dust has drifted for. */
  breath: SharedValue<number>;
  drift: SharedValue<number>;
};

/** The part of the stage the page shows, and how the room is lit. */
type Page = { x: number; y: number; width: number; height: number };
type Light = { lamp: number; glow: number; lower: number; pixels: number };

/** The room with someone in it, on the stage. */
function drawRoom(
  canvas: SkCanvas,
  { room: all, glow, floors, bars, pull }: Pictures,
  page: Page,
  light: Light,
  moves: { picture: number; since: number; breath: number },
) {
  'worklet';
  const { lamp, lower } = light;
  const { picture, since } = moves;
  const up = lifted(picture);

  const [low, high, part] = between(up, FLOORS);
  const floor = floors[low];
  lit.setShader(
    room.makeShaderWithChildren(
      [floor.x, floor.y, floor.x + floor.width, floor.y + floor.height, all.x, all.x + all.width, part, lamp, light.glow, light.pixels, lower],
      [placed(all), placed(floor), placed(floors[high]), placed({ ...glow, x: LOGO.x + glow.x, y: LOGO.y + glow.y })],
    ),
  );
  canvas.drawRect(Skia.XYWHRect(page.x, page.y, page.width, page.height), lit);

  // Breathing, they grow by so little from their feet that only stillness would show.
  const grown = 1 + 0.0036 * moves.breath;
  canvas.save();
  canvas.translate(0, FEET * (1 - grown));
  canvas.scale(1, grown);
  const hands = HANDS[picture];
  const [under, over, way] = between(up, BARS);
  const to = bars[under];
  lit.setShader(
    bar.makeShaderWithChildren(
      [way, hang(picture, HANDS[0] - hands, since), lamp, lower],
      [placed(to, hands - HANDS[barsAt[under]]), placed(bars[over], hands - HANDS[barsAt[over]])],
    ),
  );
  canvas.drawRect(Skia.XYWHRect(to.x - 3, hands - 45, to.width + 6, 95), lit);

  const them = pull[Math.max(0, pull.length - 1 - (PULL - picture))];
  lit.setShader(lifter.makeShaderWithChildren([lamp, flare(picture, since), lower], [placed(them)]));
  canvas.drawRect(Skia.XYWHRect(them.x, them.y, them.width, them.height), lit);
  canvas.restore();
}

/**
 * Draws all of it once, for the splash screen's colour to go over: what's drawn for the first time takes the graphics
 * chip a moment, which nobody sees while nothing moves yet.
 */
function drawAhead(canvas: SkCanvas, pictures: Pictures, page: Page, light: Light) {
  'worklet';
  const { logo, floors, bars, pull } = pictures;
  drawRoom(canvas, pictures, page, light, { picture: PULL, since: 0, breath: 0 });
  for (const { image } of [logo, ...floors, ...bars, ...pull]) {
    const whole = Skia.XYWHRect(0, 0, image.width(), image.height());
    canvas.drawImageRectOptions(image, whole, Skia.XYWHRect(0, 0, 2, 2), FilterMode.Linear, MipmapMode.None, null);
  }
}
/** Drawn over that, the colour is this much short of whole: what's wholly covered isn't drawn at all. */
const OVER = 0.996;

type Props = {
  /** Null before they're here: then there's what the splash screen had. */
  pictures: Pictures | null;
  fit: WelcomeFit;
  width: number;
  height: number;
  moves: Moves;
  /** Nothing moves: the splash screen dissolves into the finished picture. */
  still: boolean;
};

/** The first screen's picture, from the splash screen on: the logo lights a dark room, and someone lifts in it. */
export function WelcomeScene({ pictures, fit, width, height, moves, still }: Props) {
  const { clock, lift, since, breath, drift } = moves;
  const { k, x, y } = fit.fit;
  const pixels = k * PixelRatio.get();
  const lower = (fit.name - y) / k - 560;
  const from = { x: (width - splash.mark) / 2, y: (height - splash.mark / MARK_ASPECT) / 2, k: splash.mark / WIDTH };
  const to = { x: x + LOGO.x * k, y: y + LOGO.y * k, k: (LOGO.width / WIDTH) * k };
  const drawn = useDerivedValue(() => {
    const at = opening(clock.get());
    const picture = Math.round(lift.get());
    const page = { x: -x / k, y: -y / k, width: width / k, height: height / k };
    const ahead = pictures !== null && clock.get() === 0;
    return createPicture((canvas) => {
      canvas.drawColor(Skia.Color('black'));
      if (pictures && (ahead || at.lamp > 0)) {
        canvas.save();
        canvas.translate(x, y);
        canvas.scale(k, k);
        if (ahead) drawAhead(canvas, pictures, page, { lamp: 1, glow: GLOWS, lower, pixels });
        else {
          drawRoom(canvas, pictures, page, { lamp: at.lamp, glow: at.glow, lower, pixels }, { picture, since: since.get(), breath: breath.get() });
          if (!still) drawMotes(canvas, drift.get(), at.lamp);
        }
        canvas.restore();
      }
      if (at.cover > 0) {
        cover.setAlphaf(ahead ? OVER : at.cover);
        canvas.drawRect(Skia.XYWHRect(0, 0, width, height), cover);
      }

      // The splash screen's W on its way to become the lamp. With Reduce Motion one goes as the other comes.
      const flown = still ? 0 : at.flown;
      const turned = still ? 1 - at.cover : at.glass;
      const flat = pictures ? (still ? at.cover : at.flat) : 1;
      const w = {
        x: from.x + (to.x - from.x) * flown,
        y: from.y + (to.y - from.y) * flown,
        k: from.k + (to.k - from.k) * flown,
      };
      if (pictures && turned > 0) {
        const { image, ...box } = pictures.logo;
        const on = still ? to : w;
        const unit = (on.k * WIDTH) / LOGO.width;
        glass.setAlphaf(turned);
        canvas.drawImageRectOptions(
          image,
          Skia.XYWHRect(0, 0, image.width(), image.height()),
          Skia.XYWHRect(on.x + box.x * unit, on.y + box.y * unit, box.width * unit, box.height * unit),
          FilterMode.Linear,
          MipmapMode.None,
          glass,
        );
      }
      if (flat > 0) {
        ink.setColor(Float32Array.of(1, 1, 1, flat));
        canvas.save();
        canvas.translate(w.x, w.y);
        canvas.scale(w.k, w.k);
        for (const slab of W) canvas.drawPath(slab, ink);
        canvas.restore();
      }
    });
  });
  useEffect(() => {
    const drop = () => {
      'worklet';
      drawn.get().dispose();
    };
    // The last frame would be remembered with the room in it, long after the screen has gone.
    return () => void setTimeout(() => scheduleOnUI(drop), 1000);
  }, [drawn]);
  return (
    <Canvas colorSpace="srgb" style={StyleSheet.absoluteFill}>
      <Drawing picture={drawn} />
    </Canvas>
  );
}
