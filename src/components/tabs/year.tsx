import { Canvas, createPicture, PaintStyle, Picture as Drawing, Skia, TileMode } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { useAccent, useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { recolored } from '@/lib/one/recolor';
import { daysOf, monthAt, settings, studsIn } from '@/lib/tabs/studs';
import { startOfMonth } from '@/lib/training';

import { words } from './parts';

type Days = { has: (day: number) => boolean };
type Props = {
  /** The first of each month, as local midnights. */
  months: number[];
  today: number;
  /** Local midnights with a workout, and those this week that are planned to have one. */
  trained: Days;
  planned: Days;
  /** Workouts by the first of the month. */
  counts: Map<number, number>;
  /** The first of the month of the first workout. */
  first: number;
  width: number;
  /** On its own: larger, with a dot for each day of rest. */
  large?: boolean;
  /** The month that's open. */
  chosen?: number;
  onPick: (month: number) => void;
};

/** How far a lit day's light reaches, on days 7 wide. */
const LIGHT = 10;
const RING = 1.5;
/** A day of rest in a large year, against one trained. */
const REST = 0.4;
/** Months with nothing in them to open are fainter. */
const CLOSED = 0.5;
const alpha = (share: number) => Math.round(share * 255).toString(16).padStart(2, '0');

/** A year day by day: those trained are lit, those planned this week are ringed, and so is today. A month opens on its own. */
export function YearStuds({ months, today, trained, planned, counts, first, width, large = false, chosen, onPick }: Props) {
  const c = useColors();
  const accent = useAccent();
  const paper = usePaper();
  const { dark, ink } = paper;
  const thisMonth = startOfMonth(today);
  const isOpen = (month: number) => month >= first && month <= thisMonth;
  const { fontScale } = useWindowDimensions();
  const text = Math.min(MAX_TEXT_SCALE, Math.max(1, fontScale));
  const setting = large ? settings.large : settings.small;
  const studs = studsIn(width, text, setting);
  const { day, month: box } = studs;
  const k = day / 7;
  const height = monthAt(months.length - 1, studs).y + box.height;

  const picture = useMemo(() => {
    const size = studsIn(width, text, setting);
    const r = size.day / 2;
    const paint = (color: string) => {
      const made = Skia.Paint();
      made.setAntiAlias(true);
      made.setColor(Skia.Color(color));
      return made;
    };
    const ring = (color: string) => {
      const made = paint(color);
      made.setStyle(PaintStyle.Stroke);
      made.setStrokeWidth(RING);
      return made;
    };
    const plain = dark ? '#FFFFFF' : '#3C3C43';
    const share = dark ? 0.165 : 0.17;
    const [off, closed] = [paint(plain + alpha(share)), paint(plain + alpha(share * CLOSED))];
    const [now, coming] = [ring(ink), ring(c.accent + alpha(0.7))];
    // Each day is lit from its top left.
    const lit = paint('#000000');
    const spot = { x: (dark ? 0.38 : 0.36) * size.day - r, y: (dark ? 0.32 : 0.3) * size.day - r };
    lit.setShader(
      Skia.Shader.MakeRadialGradient(
        spot,
        0.92 * size.day,
        (dark ? [recolored('#FFB3C3', accent), c.accent] : [recolored('#F7A3B7', accent), recolored('#C22A52', accent), c.accent]).map((color) => Skia.Color(color)),
        dark ? [0, 0.62] : [0, 0.4, 0.85],
        TileMode.Clamp,
      ),
    );
    const light = paint('#000000');
    light.setShader(
      Skia.Shader.MakeRadialGradient(
        { x: 0, y: 0 },
        (LIGHT * size.day) / 7,
        [0.26, 0.15, 0.04, 0].map((share) => Skia.Color(c.accent + alpha(share))),
        [0, 0.36, 0.7, 1],
        TileMode.Clamp,
      ),
    );
    return createPicture((canvas) => {
      months.forEach((month, i) => {
        const at = monthAt(i, size);
        const rest = month >= first && month <= startOfMonth(today) ? off : closed;
        for (const { day, x, y } of daysOf(month, size)) {
          canvas.save();
          canvas.translate(LIGHT * 2 + at.x + x, at.y + y);
          if (trained.has(day)) {
            if (dark) canvas.drawCircle(0, 0, (LIGHT * size.day) / 7, light);
            canvas.drawCircle(0, 0, r, lit);
          } else if (large || (day !== today && !planned.has(day))) canvas.drawCircle(0, 0, large ? r * REST : r, rest);
          if (day === today) canvas.drawCircle(0, 0, r - RING / 2, now);
          else if (planned.has(day)) canvas.drawCircle(0, 0, r - RING / 2, coming);
          canvas.restore();
        }
      });
    });
  }, [months, today, trained, planned, first, width, text, setting, large, dark, ink, accent, c.accent]);

  return (
    <View style={{ height }}>
      <Canvas pointerEvents="none" style={[styles.days, { width: width + 4 * LIGHT, height: height + LIGHT * k }]}>
        <Drawing picture={picture} />
      </Canvas>
      {months.map((month, i) => {
        const at = monthAt(i, studs);
        const count = counts.get(month) ?? 0;
        const open = isOpen(month);
        const date = new Date(month);
        return (
          <Pressable
            key={month}
            disabled={!open}
            onPress={() => onPick(month)}
            accessibilityRole="button"
            accessibilityLabel={`${date.toLocaleDateString(undefined, { month: 'long' })}, ${count === 0 ? 'no workouts' : `${count} ${count === 1 ? 'workout' : 'workouts'}`}`}
            accessibilityState={chosen === undefined ? undefined : { selected: month === chosen }}
            // A month before the first workout or still to come holds nothing to hear.
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
            style={[styles.month, { left: at.x, top: at.y, width: box.width, height: box.height }]}>
            {({ pressed }) => (
              <>
                <View style={[styles.label, !open && styles.closed]}>
                  <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.small, styles.name, { color: month === chosen ? c.accent : paper.ink }]}>
                    {date.toLocaleDateString(undefined, { month: 'short' })}
                  </Text>
                  {count > 0 && (
                    <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.small, { color: paper.dim }]}>
                      {count}
                    </Text>
                  )}
                </View>
                {/* Its days are drawn with all the others', so they dim under this. */}
                {pressed && <View style={[styles.veil, { backgroundColor: paper.page }]} />}
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  days: { position: 'absolute', left: -2 * LIGHT, top: 0 },
  month: { position: 'absolute' },
  label: { flexDirection: 'row', justifyContent: 'space-between' },
  name: { flexShrink: 1 },
  closed: { opacity: CLOSED },
  veil: { position: 'absolute', left: -6, right: -6, top: 0, bottom: -6, opacity: 0.5 },
});
