import { Canvas, Circle, DashPathEffect, Line, RadialGradient, Rect, vec } from '@shopify/react-native-skia';
import { useState } from 'react';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';

import { alpha, HeartGlyph, HeartLine } from '@/components/heart-line';
import { hex, radius, spacing, useColors } from '@/constants/theme';
import { CARD_GAP, heartAxis, heartSummary, minuteTicks, type HeartSample } from '@/lib/heart';
import { MAX_TEXT_SCALE } from '@/lib/keypad';

const CHART = 168;
/** The minutes under the plot. */
const FOOT = 22;
/** The BPM to the right of it. */
const LABELS = 30;
const PLOT = CHART - FOOT;

/**
 * A finished workout's heart rate: the average and the highest reading, and every reading within its
 * times as a line, broken where readings are missing. Placed from the workout's start, so a watch
 * opened late shows as a gap at the start.
 */
export function HeartRateCard({
  samples,
  startedAt,
  endedAt,
}: {
  samples: HeartSample[];
  startedAt: number;
  endedAt: number;
}) {
  const c = useColors();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const plain = hex[scheme];
  const [width, setWidth] = useState(0);
  const [cardWidth, setCardWidth] = useState(0);
  const summary = heartSummary(samples);
  if (!summary) return null;

  const { lo, hi, grid } = heartAxis(samples);
  const plot = Math.max(width - LABELS, 1);
  const length = Math.max(endedAt - startedAt, 60_000);
  const x = (at: number) => ((at - startedAt) / length) * plot;
  const y = (bpm: number) => PLOT - ((bpm - lo) / (hi - lo)) * PLOT;
  const ticks = minuteTicks(endedAt - startedAt);
  const peak = { x: x(summary.maxAt), y: y(summary.max) };

  return (
    <View
      accessible
      accessibilityLabel={`Heart rate. Average ${summary.average}, max ${summary.max} beats per minute.`}
      onLayout={(e) => setCardWidth(e.nativeEvent.layout.width)}
      style={[styles.card, { backgroundColor: c.surface }]}>
      {cardWidth > 0 && (
        // A breath of red from the heart's corner, the card's one gradient.
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Rect x={0} y={0} width={cardWidth} height={1000} dither>
            <RadialGradient
              c={vec(cardWidth * 0.95, 4)}
              r={260}
              colors={[alpha(c.heart, scheme === 'dark' ? 0.2 : 0.09), alpha(c.heart, 0)]}
            />
          </Rect>
        </Canvas>
      )}
      <View style={styles.top}>
        <Figure label="Average" value={summary.average} />
        <Figure label="Max" value={summary.max} />
        <View style={styles.glyph}>
          <HeartGlyph
            size={20}
            colors={[c.heartHot, c.heart, c.heartDeep]}
            color={c.heart}
            glow={scheme === 'dark' ? 0.6 : 0.35}
          />
        </View>
      </View>
      <View style={styles.chart} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <Canvas style={StyleSheet.absoluteFill}>
            {grid.map((value) => (
              <Line key={value} p1={vec(0, y(value))} p2={vec(plot, y(value))} color={plain.grid} strokeWidth={1} />
            ))}
            <Line p1={vec(0, PLOT)} p2={vec(plot, PLOT)} color={plain.grid} strokeWidth={1} />
            {ticks.map((minute) => (
              <Line
                key={minute}
                p1={vec(x(startedAt + minute * 60_000), PLOT)}
                p2={vec(x(startedAt + minute * 60_000), PLOT + 4)}
                color={plain.grid}
                strokeWidth={1}
              />
            ))}
            <HeartLine
              samples={samples}
              from={startedAt}
              to={startedAt + length}
              lo={lo}
              hi={hi}
              width={plot}
              height={PLOT}
              gap={CARD_GAP}
              color={c.heart}
              gradient={[c.heartHot, c.heart, alpha(c.heartDeep, scheme === 'dark' ? 0.85 : 0.75)]}
              area={scheme === 'dark' ? [0.5, 0.16] : [0.4, 0.14]}
            />
            <Line
              p1={vec(0, y(summary.average))}
              p2={vec(plot, y(summary.average))}
              color={alpha(plain.text, scheme === 'dark' ? 0.4 : 0.32)}
              strokeWidth={1}>
              <DashPathEffect intervals={[3, 3]} />
            </Line>
            <Circle cx={peak.x} cy={peak.y} r={5.5} color={plain.surface} />
            <Circle cx={peak.x} cy={peak.y} r={4} color={c.heartText} />
          </Canvas>
        )}
        {width > 0 && (
          <>
            {grid.map((value) => (
              <Text
                key={value}
                allowFontScaling={false}
                style={[styles.axis, styles.bpm, { left: plot + 6, top: y(value) - 8, color: c.textSecondary }]}>
                {value}
              </Text>
            ))}
            {ticks.map((minute, i) => (
              <Text
                key={minute}
                allowFontScaling={false}
                style={[
                  styles.axis,
                  styles.minute,
                  i === 0
                    ? { left: 0, textAlign: 'left' }
                    : { left: x(startedAt + minute * 60_000) - MINUTE_WIDTH / 2 },
                  { top: PLOT + 6, color: c.textSecondary },
                ]}>
                {minute}
              </Text>
            ))}
            <Text allowFontScaling={false} style={[styles.peak, peakPlace(peak, plot), { color: c.heartText }]}>
              {summary.max}
            </Text>
          </>
        )}
      </View>
    </View>
  );
}

/**
 * The highest reading's number, above its dot and kept inside the plot: at either end it's aligned
 * to that edge rather than centred, so it's never cut off by the card or run into the BPM beside it.
 */
function peakPlace(peak: { x: number; y: number }, plot: number) {
  const top = Math.max(peak.y - 24, -spacing.sm);
  if (peak.x < PEAK_WIDTH / 2) return { left: 0, top, textAlign: 'left' as const };
  if (peak.x > plot - PEAK_WIDTH / 2) return { left: plot - PEAK_WIDTH, top, textAlign: 'right' as const };
  return { left: peak.x - PEAK_WIDTH / 2, top };
}

function Figure({ label, value }: { label: string; value: number }) {
  const c = useColors();
  return (
    <View style={styles.figure}>
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.label, { color: c.textSecondary }]}>
        {label}
      </Text>
      <View style={styles.valueRow}>
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.value, { color: c.text }]}>
          {value}
        </Text>
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.unit, { color: c.textSecondary }]}>
          BPM
        </Text>
      </View>
    </View>
  );
}

const MINUTE_WIDTH = 40;
const PEAK_WIDTH = 48;

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.group,
    borderCurve: 'continuous',
    padding: spacing.md,
    gap: spacing.md,
    overflow: 'hidden',
  },
  // At the largest text sizes Max goes under Average rather than past the card's edge.
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: 28, rowGap: spacing.sm },
  glyph: { marginLeft: 'auto', paddingTop: 2 },
  figure: { gap: 2 },
  label: { fontSize: 15 },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  value: { fontSize: 28, fontWeight: '600', fontVariant: ['tabular-nums'] },
  unit: { fontSize: 14, fontWeight: '600' },
  chart: { height: CHART },
  axis: { position: 'absolute', fontSize: 12, fontWeight: '500', fontVariant: ['tabular-nums'] },
  bpm: { width: LABELS - 6 },
  minute: { width: MINUTE_WIDTH, textAlign: 'center' },
  peak: { position: 'absolute', width: PEAK_WIDTH, textAlign: 'center', fontSize: 12, fontWeight: '700' },
});
