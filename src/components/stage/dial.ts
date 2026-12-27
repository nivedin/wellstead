import { createPicture, Skia, type SkCanvas, type SkPicture } from '@shopify/react-native-skia';
import { useEffect } from 'react';
import {
  useDerivedValue,
  useSharedValue,
  withTiming,
  type DerivedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { drawFigure } from '@/components/one/number';
import { type } from '@/components/one/pictures';
import { dialAt, onEdge, said, type Dial, type Says } from '@/lib/onboarding/plinth';

const line = Skia.Paint();
line.setAntiAlias(true);
line.setStyle(1);
const fill = Skia.Paint();
fill.setAntiAlias(true);
const mark = Skia.PathBuilder.Make().moveTo(-5.5, -9).lineTo(5.5, -9).lineTo(0, -1.5).close().build();

/** The plinth's edge with `value` under its mark. */
function drawDial(canvas: SkCanvas, value: number, dial: Dial, says: Says, light: number, ink: string) {
  'worklet';
  const colour = Skia.Color(ink);
  const { ticks, numerals } = dialAt(value, dial);
  line.setColor(colour);
  fill.setColor(colour);
  for (const t of ticks) {
    line.setAlphaf(t.light * light);
    line.setStrokeWidth(t.wide);
    canvas.drawLine(t.x0, t.y0, t.x1, t.y1, line);
  }
  for (const n of numerals) {
    const text = said(n.value, says);
    let wide = 0;
    for (const c of text) wide += type.widths[c] * dial.size;
    fill.setAlphaf(n.light * light);
    canvas.save();
    // It leans with the edge, and stands upright.
    canvas.concat([n.lean.x, 0, n.x, n.lean.y, 1, n.y, 0, 0, 1]);
    let x = -wide / 2;
    for (const c of text) {
      drawFigure(canvas, c, x, dial.size * 0.36, dial.size, fill, type.figures);
      x += type.widths[c] * dial.size;
    }
    canvas.restore();
  }
  const at = onEdge(0, 0);
  fill.setAlphaf(light);
  canvas.save();
  canvas.translate(at.x, at.y);
  canvas.drawPath(mark, fill);
  canvas.restore();
}

/** What's on the plinth's edge as `turned` goes by under its mark. The dial that was there goes with what it said. */
export function useDial(
  turned: SharedValue<number>,
  dial: Dial | null,
  says: Says,
  dark: boolean,
): DerivedValue<SkPicture> {
  const shown = useSharedValue(dial ? 1 : 0);
  const has = dial !== null;
  const last = useSharedValue<{ dial: Dial; says: Says } | null>(dial && { dial, says });
  useEffect(() => {
    if (dial) last.set({ dial, says });
    shown.set(withTiming(has ? 1 : 0, { duration: 220 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a dial is one of a few that never change
  }, [has, says, dial?.major, dial?.least, dial?.most, shown, last]);
  const ink = dark ? '#FFFFFF' : '#131316';
  return useDerivedValue(() =>
    createPicture((canvas) => {
      const on = last.get();
      if (on && shown.get() > 0) drawDial(canvas, turned.get(), on.dial, on.says, shown.get(), ink);
    }),
  );
}
