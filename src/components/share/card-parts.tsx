import { Canvas, Fill, LinearGradient, Path, Rect, Skia, vec } from '@shopify/react-native-skia';
import { Fragment, useMemo, type ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';

import { BrandMark, MARK_ASPECT } from '@/components/brand-mark';
import type { Accent } from '@/constants/accents';
import type { Unit } from '@/db/types';
import type { FinishRecord, FinishSummary, WorkoutDetail } from '@/db/workouts';
import type { ShareWeek, WeekBest } from '@/lib/share-cards';

/** A card's size in points. Drawn at 3× it's a 1080 × 1920 story. */
export const CARD_WIDTH = 360;
export const CARD_HEIGHT = 640;
/** The side margin inside a card. */
export const EDGE = 28;
/** The dark cards' page. */
export const INK = '#0B0B0C';
export const SOFT = 'rgba(255, 255, 255, 0.72)';
export const QUIET = 'rgba(255, 255, 255, 0.58)';
/** The Full Workout card's paper, its ink, its quieter text and its rules. */
export const PAPER = { page: '#F4F1EC', ink: '#18181B', soft: '#6E6A65', line: '#DDD6CD', warmup: '#8A857F' };

/** What every card is drawn from. */
export type CardData = {
  workout: WorkoutDetail;
  summary: FinishSummary;
  unit: Unit;
  accent: Accent;
  /** The Record card's records, the hero first. */
  records: FinishRecord[];
  /** The hero record's lift, its best a week; null when there's too little to draw. */
  line: WeekBest[] | null;
  week: ShareWeek | null;
};

/** Inter, bundled for the cards, so a card looks the same from any phone. */
export const inter = (fontWeight: '500' | '600' | '700' | '800'): TextStyle => ({ fontFamily: 'Inter', fontWeight });

/** Text on a card, which is a picture: it keeps its size whatever the phone's text size. */
export function CardText(props: TextProps) {
  return <Text allowFontScaling={false} {...props} />;
}

/** The brand's 12 pt name. */
const BRAND = 12;

/** A soft dark shadow, for white over a photo the person picked, which may be light. */
const SHADOW = { color: 'rgba(0, 0, 0, 0.4)', radius: 16, dy: 1 };
/** The shadow as text casts it. */
export const textShadow: TextStyle = {
  textShadowColor: SHADOW.color,
  textShadowRadius: SHADOW.radius,
  textShadowOffset: { width: 0, height: SHADOW.dy },
};
/** And as the mark casts it: tighter, as it's small and its strokes thin, so it's as dark as the name's. */
const markShadow = { color: SHADOW.color, blur: SHADOW.radius / 4, dy: SHADOW.dy };

/**
 * The mark as tall as the name's capitals (Inter's are 0.727 of the size), and the name. `shadow` for one over
 * a photo, as the Sticker is.
 */
export function Lockup({ color, shadow = false }: { color: string; shadow?: boolean }) {
  return (
    <View style={styles.lockup}>
      {/* A card is captured at the screen's density, then resampled to the story's: the cut follows the screen's. */}
      <BrandMark size={BRAND * 0.727 * MARK_ASPECT} color={color} shadow={shadow ? markShadow : undefined} />
      <CardText style={[inter('700'), styles.brand, { color }, shadow && textShadow]}>Wellstead</CardText>
    </View>
  );
}

/** A small capitalised label, as over a number. */
export function Label({
  children,
  color = QUIET,
  style,
}: {
  children: ReactNode;
  color?: string;
  style?: StyleProp<TextStyle>;
}) {
  return (
    <CardText style={[inter('600'), styles.label, { color }, style]} numberOfLines={1}>
      {children}
    </CardText>
  );
}

/** Numbers each with a small unit after it, in one line: "5,610 kg", "2 h 51 m". */
export function Figure({
  parts,
  size,
  color = '#FFFFFF',
  unitColor = SOFT,
}: {
  parts: [string, string | null][];
  size: number;
  color?: string;
  unitColor?: string;
}) {
  return (
    <CardText
      numberOfLines={1}
      style={[
        inter('800'),
        { fontSize: size, lineHeight: Math.round(size * 1.1), letterSpacing: -0.035 * size, color },
        styles.numbers,
      ]}>
      {parts.map(([value, unit], i) => (
        <Fragment key={i}>
          {i > 0 ? ' ' : ''}
          {value}
          {unit && (
            <CardText style={[inter('600'), { fontSize: Math.round(size * 0.42), letterSpacing: 0, color: unitColor }]}>
              {` ${unit}`}
            </CardText>
          )}
        </Fragment>
      ))}
    </CardText>
  );
}

/** Android cuts a "y" at the foot of a line this close to the next: this much of the size is kept for it, and takes no room on the card. */
const UNDER = 0.16;

/** A workout's name, as large as it fits, on lines so many times that apart. */
export function CardName({ name, largest, line, style }: { name: string; largest: number; line: number; style: TextStyle }) {
  const size = titleSize(name, largest);
  return (
    <CardText
      style={[inter('800'), style, { fontSize: size, lineHeight: size * line, paddingBottom: size * UNDER, marginBottom: -size * UNDER }]}
      numberOfLines={2}>
      {name}
    </CardText>
  );
}

/** Long names come down a size and may take two lines. */
function titleSize(name: string, largest: number): number {
  const length = name.trim().length;
  if (length <= 10) return largest;
  return Math.max(Math.round(largest * 0.62), Math.round(largest * Math.min(1, 12 / length)));
}

/** The size a number is drawn so it fills no more than `room` across. */
export function fitSize(text: string, largest: number, room: number): number {
  const ems = [...text].reduce((total, ch) => total + (/[0-9]/.test(ch) ? 0.56 : /[.,:]/.test(ch) ? 0.28 : 0.62), 0);
  return Math.min(largest, Math.floor(room / Math.max(ems, 1)));
}

/** "Fri 19 Dec", in the phone's own order. */
export const cardDate = (at: number) =>
  new Date(at).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

export const recordsLabel = (count: number) => `${count} new ${count === 1 ? 'record' : 'records'}`;

/** A colour at an opacity, as Skia and views both take it. */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** A vertical shade across a card, as behind text laid over a photo. */
export function Shade({ colors, height, style }: { colors: string[]; height: number; style: StyleProp<ViewStyle> }) {
  return (
    <Canvas style={[styles.shade, { height }, style]} pointerEvents="none">
      <Rect x={0} y={0} width={CARD_WIDTH} height={height}>
        <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={colors} />
      </Rect>
    </Canvas>
  );
}

/** The squares that say a picture is see-through: behind the Sticker card here, never in it. */
export function Checkerboard() {
  const squares = useMemo(() => {
    const path = Skia.PathBuilder.Make();
    for (let y = 0; y < CARD_HEIGHT / 20; y++) {
      for (let x = 0; x < CARD_WIDTH / 20; x++)
        if ((x + y) % 2 === 0) path.addRect(Skia.XYWHRect(x * 20, y * 20, 20, 20));
    }
    return path.build();
  }, []);
  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Fill color="#161618" />
      <Path path={squares} color="#202023" />
    </Canvas>
  );
}

const styles = StyleSheet.create({
  lockup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  brand: { fontSize: BRAND, letterSpacing: -0.1 },
  label: { fontSize: 10, letterSpacing: 1.2, textTransform: 'uppercase' },
  numbers: { fontVariant: ['tabular-nums'] },
  shade: { position: 'absolute', left: 0, right: 0 },
});
