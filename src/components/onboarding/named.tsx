import { createPicture, Picture as Drawing, Skia, type SkPicture } from '@shopify/react-native-skia';
import { useEffect } from 'react';
import {
  Easing,
  ReduceMotion,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { useTint } from '@/components/one/body';
import { usePaper } from '@/components/one/paper';
import { Sheet, useBeat } from '@/components/one/scene';
import { drawName, type Lettered } from '@/components/tabs/lettering';
import { useColors } from '@/constants/theme';
import type { Glow } from '@/lib/one/scenes';
import { SHEET, standing, type Under } from '@/lib/tabs/under';

import { Lifter } from './lifter';
import type { SceneProps } from './scenes';

const ease = Easing.bezier(0.23, 1, 0.32, 1);
/** The words' light, by night and by day, across them. */
const lit = { dark: { from: '#FFFFFF', to: '#D3CCCE' }, light: { from: '#1D1D21', to: '#111114' } };

/** Someone holding up a bare bar with words standing on it. */
type Props = SceneProps & {
  view: Under;
  glow: Glow;
  /** Their muscles are lit: they come alive a moment after it's so. */
  alive: boolean;
  /** Where the picture goes out to the page. */
  fade: SharedValue<readonly [number, number]>;
  text: string;
  /** It's only what to write there. */
  asked?: boolean;
  /** A mark blinks where the next letter goes. */
  typing?: boolean;
};

export function NamedScene({ fit, dark, accent, view, glow, alive, fade, text, asked = false, typing = false }: Props) {
  const heat = useSharedValue(0);
  useEffect(() => {
    heat.set(withDelay(alive ? 260 : 0, withTiming(alive ? 1 : 0, { duration: 500, reduceMotion: ReduceMotion.Never }), ReduceMotion.Never));
  }, [alive, heat]);
  const tint = useTint(accent);
  const words = useWords({ view, text, asked, typing, dark });
  return (
    <Sheet fit={fit} top={90} foot={580}>
      <Drawing picture={words} />
      <Lifter dark={dark} view={view} glow={glow} live={{ heat, tint, fade }} />
    </Sheet>
  );
}

const mark = Skia.Paint();
mark.setAntiAlias(true);

type Written = { letters: SkPicture; at: Lettered };

/** The words on the bar. As they're typed they make room for each letter, rather than jump. */
function useWords({ view, text, asked, typing, dark }: { view: Under; text: string; asked: boolean; typing: boolean; dark: boolean }) {
  const c = useColors();
  const paper = usePaper();
  const still = useReducedMotion();
  const written = useSharedValue<Written | null>(null);
  // How the letters stood before the last change, against how they stand now.
  const before = useSharedValue({ size: 1, x: 0 });
  const settled = useSharedValue(1);
  const blink = useSharedValue(0);
  const beat = useBeat();
  const off = paper.off;

  useEffect(() => {
    let at: Lettered | null = null;
    const tint = asked ? { from: off, to: off } : lit[dark ? 'dark' : 'light'];
    const letters = createPicture((canvas) => {
      at = drawName(canvas, text, tint);
    }, Skia.XYWHRect(-200, -100, SHEET.width + 400, SHEET.height + 200));
    const now = at as Lettered | null;
    const was = written.get();
    written.set(now && { letters, at: now });
    settled.set(1);
    if (!was || !now || still || !typing || asked || was.at.lines !== now.lines) return;
    // The first letter stays where it was, at the size it had, and goes to where it is.
    before.set({ size: was.at.size / now.size, x: was.at.from });
    settled.set(0);
    settled.set(withTiming(1, { duration: 170, easing: ease }));
  }, [text, asked, typing, dark, off, still, written, before, settled]);

  // Lit again with every letter.
  useEffect(() => {
    if (!typing || still) {
      blink.set(typing ? 1 : 0);
      return;
    }
    const at = (value: number, after: number) => withDelay(after, withTiming(value, { duration: 0 }));
    blink.set(withRepeat(withSequence(at(1, 0), at(0, 583), at(0, 477)), -1));
  }, [typing, text, still, blink]);

  const stand = standing(view);
  const accent = c.accent;
  return useDerivedValue(() => {
    beat.get();
    const now = written.get();
    return createPicture((canvas) => {
      if (!now) return;
      const { size, from, to, foot } = now.at;
      const t = settled.get();
      const k = 1 + (before.get().size - 1) * (1 - t);
      const x = from + (before.get().x - from) * (1 - t);
      canvas.save();
      canvas.concat(stand);
      canvas.save();
      canvas.translate(x, foot);
      canvas.scale(k, k);
      canvas.translate(-from, -foot);
      canvas.drawPicture(now.letters);
      canvas.restore();
      if (blink.get() > 0) {
        mark.setColor(Skia.Color(accent));
        mark.setAlphaf(blink.get());
        const tall = 0.76 * size * k;
        const wide = 0.055 * size * k;
        // Before what's only asked for, and after what's been typed.
        const at = asked ? from - 0.06 * size : x + (to - from) * k + 0.05 * size * k;
        canvas.drawRRect({ rect: { x: at, y: foot - tall + 0.02 * size, width: wide, height: tall }, rx: wide / 2, ry: wide / 2 }, mark);
      }
      canvas.restore();
    }, Skia.XYWHRect(0, 0, 390, 844));
  });
}
