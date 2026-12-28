import { Canvas, Circle, LinearGradient, Path, Skia, vec } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Unit } from '@/db/types';
import type { FinishRecord } from '@/db/workouts';
import { withoutEquipment } from '@/lib/labels';
import { formatSetWithUnit, repsWord, signedWeight } from '@/lib/set-format';
import { recordGain, weekPlace, type WeekBest } from '@/lib/share-cards';
import { formatDuration, formatWeight } from '@/lib/units';

import { CardText, cardDate, EDGE, fitSize, INK, inter, Label, Lockup, withAlpha, type CardData } from './card-parts';

const LINE_WIDTH = 304;
const LINE_HEIGHT = 112;

/** A new record, big: the heaviest of the workout's, the lift's line up to it, and up to two more. */
export function RecordCard({ data }: { data: CardData }) {
  const { records, summary, unit, accent, line } = data;
  const [hero, ...more] = records;
  if (!hero) return null;
  const shownIn = hero.unit ?? unit;
  const { big, small, after } = heroParts(hero, shownIn);
  const gain = recordGain(hero, shownIn);
  const size = fitSize(big, 168, LINE_WIDTH - (small ? 64 : 0));

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <View style={[styles.pill, { backgroundColor: withAlpha(accent.dark, 0.16) }]}>
          <CardText style={[inter('700'), styles.pillText, { color: accent.dark }]}>New record</CardText>
        </View>
        <Label>{cardDate(summary.started_at)}</Label>
      </View>

      <View style={styles.hero}>
        <CardText style={[inter('600'), styles.lift]} numberOfLines={1}>
          {withoutEquipment(hero.name)}
        </CardText>
        <View style={styles.bigRow}>
          <CardText
            style={[
              inter('800'),
              styles.big,
              { fontSize: size, lineHeight: Math.round(size * 0.98), letterSpacing: -0.07 * size },
              // iOS takes the tracking off after the last digit too, so its box is too narrow and clips the glyph:
              // give the width back as padding and take it off the layout again.
              { paddingRight: 0.07 * size, marginRight: -0.07 * size },
            ]}
            numberOfLines={1}>
            {big}
          </CardText>
          {small && <CardText style={[inter('700'), styles.small]}>{small}</CardText>}
        </View>
        {after && <CardText style={[inter('700'), styles.after]}>{after}</CardText>}
      </View>

      <View style={styles.space} />

      {line && (
        <View>
          <RecordLine line={line} at={summary.ended_at} color={accent.dark} />
          <View style={styles.lineLabels}>
            <CardText style={[inter('600'), styles.lineLabel]}>
              {new Date(line[0].week).toLocaleDateString(undefined, { month: 'short' })}
            </CardText>
            {gain && <CardText style={[inter('600'), styles.lineLabel, { color: accent.dark }]}>{gain}</CardText>}
          </View>
        </View>
      )}
      {!line && gain && <CardText style={[inter('700'), styles.gain, { color: accent.dark }]}>{gain}</CardText>}

      {more.length > 0 && (
        <View style={styles.more}>
          {more.map((r) => (
            <View key={r.set_id} style={styles.moreRow}>
              <View style={[styles.dot, { backgroundColor: accent.dark }]} />
              <CardText style={[inter('500'), styles.moreName]} numberOfLines={1}>
                {withoutEquipment(r.name)}
              </CardText>
              <CardText style={[inter('700'), styles.moreSet]}>
                {formatSetWithUnit(r.set, r.kind, r.unit ?? unit)}
              </CardText>
            </View>
          ))}
        </View>
      )}

      <View style={styles.footer}>
        <Lockup color="rgba(255, 255, 255, 0.85)" />
        <CardText style={[inter('600'), styles.footerText]} numberOfLines={1}>
          {summary.name}
        </CardText>
      </View>
    </View>
  );
}

/** The record as the card says it: the big number, its unit beside it, and the line under it. */
function heroParts(record: FinishRecord, unit: Unit) {
  const { set, kind } = record;
  if (kind === 'duration') return { big: formatDuration(set.seconds ?? 0), small: null, after: null };
  if (kind === 'bodyweight_reps') {
    const weight = set.weight_kg ? `${signedWeight(set.weight_kg, unit, true)} ${unit}` : null;
    return { big: String(set.reps ?? 0), small: repsWord(set.reps), after: weight };
  }
  return { big: formatWeight(set.weight_kg ?? 0, unit), small: unit, after: `× ${set.reps ?? 0}` };
}

/** The lift's best a week, as a line with its area, ending in a dot at the record. */
function RecordLine({ line, at, color }: { line: WeekBest[]; at: number; color: string }) {
  const { stroke, area, end } = useMemo(() => {
    const scores = line.map((p) => p.best);
    const low = Math.min(...scores);
    const span = Math.max(...scores) - low || 1;
    const points = line.map((p) => ({
      x: weekPlace(p.week, at) * LINE_WIDTH,
      y: LINE_HEIGHT - 8 - ((p.best - low) / span) * (LINE_HEIGHT - 20),
    }));
    const path = Skia.PathBuilder.Make();
    points.forEach((p, i) => (i === 0 ? path.moveTo(p.x, p.y) : path.lineTo(p.x, p.y)));
    const fill = Skia.PathBuilder.Make().moveTo(points[0].x, LINE_HEIGHT);
    points.forEach((p) => fill.lineTo(p.x, p.y));
    fill.lineTo(points[points.length - 1].x, LINE_HEIGHT).close();
    return { stroke: path.build(), area: fill.build(), end: points[points.length - 1] };
  }, [line, at]);

  return (
    <View style={styles.chart}>
      <Canvas style={styles.chartCanvas}>
        <Path path={area}>
          <LinearGradient
            start={vec(0, 0)}
            end={vec(0, LINE_HEIGHT)}
            colors={[withAlpha(color, 0.34), withAlpha(color, 0)]}
          />
        </Path>
        <Path path={stroke} style="stroke" strokeWidth={2.2} strokeJoin="round" strokeCap="round" color={color} />
        <Circle cx={end.x} cy={end.y} r={10} color={withAlpha(color, 0.25)} />
        <Circle cx={end.x} cy={end.y} r={4.5} color="#FFFFFF" />
      </Canvas>
      <View style={styles.baseline} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, backgroundColor: INK, paddingHorizontal: EDGE, paddingTop: 30, paddingBottom: 24 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pill: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999 },
  pillText: { fontSize: 11, letterSpacing: 0.2 },
  hero: { marginTop: 46 },
  lift: { fontSize: 20, letterSpacing: -0.2, color: 'rgba(255, 255, 255, 0.86)' },
  bigRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 8 },
  big: { color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  small: { fontSize: 32, marginLeft: 10, color: 'rgba(255, 255, 255, 0.8)' },
  after: {
    marginTop: 4,
    fontSize: 40,
    letterSpacing: -1.2,
    color: 'rgba(255, 255, 255, 0.86)',
    fontVariant: ['tabular-nums'],
  },
  space: { flex: 1 },
  chart: { width: LINE_WIDTH, height: LINE_HEIGHT },
  chartCanvas: { width: LINE_WIDTH, height: LINE_HEIGHT, overflow: 'visible' },
  baseline: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  lineLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  lineLabel: { fontSize: 10, color: 'rgba(255, 255, 255, 0.5)' },
  gain: { fontSize: 20 },
  more: {
    marginTop: 22,
    paddingTop: 14,
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.16)',
  },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  moreName: { flex: 1, fontSize: 13, color: 'rgba(255, 255, 255, 0.62)' },
  moreSet: { fontSize: 13, color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22, gap: 12 },
  footerText: { flexShrink: 1, fontSize: 12, color: 'rgba(255, 255, 255, 0.62)' },
});
