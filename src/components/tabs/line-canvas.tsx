import {
  Canvas,
  createPicture,
  FilterMode,
  MipmapMode,
  Picture as Drawing,
  Skia,
  TileMode,
  type SkCanvas,
} from '@shopify/react-native-skia';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Easing, ReduceMotion, useDerivedValue, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { useBeat } from '@/components/one/scene';
import type { Fit } from '@/lib/one/scenes';
import { BOX, placeAt, seenAt, wallAt, type Place } from '@/lib/tabs/line';
import type { Stance } from '@/lib/tabs/stance';

import { usePrintLook } from './print';
import { stoodNow, wantStood, type PrintLook, type Raster, type Stood } from './prints';

/** How many show in front of the line's end and behind who's in front, once they've come up to them. */
const AHEAD = 7;
const PASSED = 1;
/** With everyone in sight, the first two rows are drawn here. The rest are rows of the page's own. */
export const ON_WALL = 6;
/** The part of the line's stage that's drawn on: whoever's just been passed stands nearer, and so lower than its foot. */
const TOP = 86;
const FOOT = 580;
/** Someone who's just been made ready comes out of the dark. */
const COMES = 260;

const face = Skia.Paint();
face.setAntiAlias(true);

/** The light on the floor under someone, round a circle of 1. */
const lightOn = (colours: [number, string][]) => {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setShader(
    Skia.Shader.MakeRadialGradient(
      { x: 0, y: 0 },
      1,
      colours.map(([, colour]) => Skia.Color(colour)),
      colours.map(([at]) => at),
      TileMode.Clamp,
    ),
  );
  return paint;
};
const floors = {
  dark: lightOn([[0, 'rgba(255, 240, 244, 0.17)'], [0.58, 'rgba(255, 240, 244, 0.05)'], [1, 'rgba(255, 240, 244, 0)']]),
  light: lightOn([[0, 'rgba(40, 40, 62, 0.26)'], [0.55, 'rgba(40, 40, 62, 0.08)'], [1, 'rgba(40, 40, 62, 0)']]),
};
/** Where it falls in someone's box. */
const FLOOR = { x: 125, y: 398, across: 111, down: 22 };

type Drawn = Raster & { from: { x: number; y: number; width: number; height: number } };
/** Someone ready to be drawn, and since when: 0 for one who was before the line was. */
type Ready = { near: Drawn; far: Drawn | null; soft: Drawn; since: number };

const drawable = (raster: Raster): Drawn => ({
  ...raster,
  from: { x: 0, y: 0, width: raster.image.width(), height: raster.image.height() },
});
const readyFrom = ({ near, far, soft }: Stood, since: number): Ready => ({
  near: drawable(near),
  far: far && drawable(far),
  soft: drawable(soft),
  since,
});

function put(canvas: SkCanvas, { image, from, on }: Drawn, at: Place, seen: number) {
  'worklet';
  if (seen < 0.004) return;
  face.setAlphaf(Math.min(1, seen));
  const { x, y, scale } = at;
  const to = {
    x: x + (on.x - BOX.width / 2) * scale,
    y: y + (on.y - BOX.height / 2) * scale,
    width: on.width * scale,
    height: on.height * scale,
  };
  canvas.drawImageRectOptions(image, from, to, FilterMode.Linear, MipmapMode.None, face);
}

const between = (a: number, b: number, t: number) => {
  'worklet';
  return a + (b - a) * t;
};

/** Everyone the line's place calls for, as they come to be ready. */
function useReady(line: Stance[], front: number, look: PrintLook): (Ready | null)[] {
  const wanted = line.map((stance, i) =>
    (i >= front - PASSED && i <= front + AHEAD) || i < ON_WALL ? JSON.stringify([stance, look]) : null,
  );
  const [ready, setReady] = useState<Map<string, Ready>>(() => {
    const there = new Map<string, Ready>();
    line.forEach(({ pose, glow }, i) => {
      const stood = wanted[i] !== null && stoodNow(pose, glow, look);
      if (stood) there.set(wanted[i]!, readyFrom(stood, 0));
    });
    return there;
  });
  const held = useRef(ready);
  const wants = wanted.join();
  useEffect(() => {
    // The one in front first, then those behind them.
    const order = line.map((_, i) => i).filter((i) => wanted[i] !== null);
    order.sort((a, b) => (a < front ? line.length + front - a : a) - (b < front ? line.length + front - b : b));
    // Those who've left the line are let go of here; the baker still holds the last ones.
    const kept = new Map([...held.current].filter(([key]) => wanted.includes(key)));
    if (kept.size < held.current.size) setReady((held.current = kept));
    const stops = order.flatMap((i) => {
      const key = wanted[i]!;
      if (held.current.has(key)) return [];
      const { pose, glow } = line[i];
      return wantStood(pose, glow, look, (stood) => setReady((held.current = new Map(held.current).set(key, readyFrom(stood, Date.now())))));
    });
    return () => stops.forEach((stop) => stop());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `wants` is who's wanted, and how they look
  }, [wants]);
  return wanted.map((key) => (key !== null && ready.get(key)) || null);
}

type Props = {
  fit: Fit;
  width: number;
  line: Stance[];
  /** Who's in front, for who else is near; and where the line is as it moves. */
  front: number;
  p: SharedValue<number>;
  /** 0 with them in line, 1 with everyone in sight. */
  open: SharedValue<number>;
  /** How much of them shows. */
  light: SharedValue<number>;
};

/** The line-up: a lifter for each template, one behind the other, or all of them side by side. */
export function LineCanvas({ fit, width, line, front, p, open, light }: Props) {
  const look = usePrintLook();
  const { dark } = look;
  const people = useReady(line, front, look);
  const { k, x, y } = fit;
  const from = Math.floor(y + TOP * k);

  // The picture is drawn again while someone comes out of the dark.
  const latest = Math.max(0, ...people.map((one) => one?.since ?? 0));
  const coming = useSharedValue(0);
  useEffect(() => {
    if (latest === 0) return;
    coming.set(0);
    coming.set(withTiming(1, { duration: COMES + 60, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
  }, [latest, coming]);

  const beat = useBeat();
  const floor = floors[dark ? 'dark' : 'light'];
  const picture = useDerivedValue(() => {
    beat.get();
    coming.get();
    const at = p.get();
    const wide = open.get();
    const lit = light.get();
    const now = Date.now();
    return createPicture((canvas) => {
      canvas.translate(x, y - from);
      canvas.scale(k, k);
      // From the back to the front.
      for (let i = people.length - 1; i >= 0; i--) {
        const one = people[i];
        if (!one) continue;
        const d = i - at;
        const onWall = i < ON_WALL;
        const seen = between(seenAt(d, dark), onWall ? 1 : 0, wide) * lit * (one.since ? Math.min(1, (now - one.since) / COMES) : 1);
        if (seen < 0.004) continue;
        const inLine = placeAt(d);
        const wall = wallAt(i);
        const place = onWall
          ? { x: between(inLine.x, wall.x, wide), y: between(inLine.y, wall.y, wide), scale: between(inLine.scale, wall.scale, wide) }
          : inLine;

        canvas.save();
        canvas.translate(place.x + (FLOOR.x - BOX.width / 2) * place.scale, place.y + (FLOOR.y - BOX.height / 2) * place.scale);
        canvas.scale(FLOOR.across * place.scale, FLOOR.down * place.scale);
        floor.setAlphaf(seen);
        canvas.drawCircle(0, 0, 1, floor);
        canvas.restore();

        // Going past, someone's out of focus before they've gone; further back, they're in less light.
        const passed = Math.min(1, Math.max(0, -d)) * (1 - wide);
        const back = Math.min(1, Math.max(0, d)) * (1 - wide);
        if (passed > 0) put(canvas, one.soft, place, seen * Math.min(1, 2.5 * passed));
        else if (one.far && back > 0) put(canvas, one.far, place, seen);
        put(canvas, one.near, place, seen * (one.far || passed > 0 ? 1 - Math.max(passed, back) : 1));
      }
    });
  });

  return (
    <Canvas colorSpace="srgb" style={[styles.canvas, { top: from, width, height: Math.ceil((FOOT - TOP) * k) }]}>
      <Drawing picture={picture} />
    </Canvas>
  );
}

const styles = StyleSheet.create({ canvas: { position: 'absolute', left: 0 } });
