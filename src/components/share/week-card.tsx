import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { weekdayNames } from '@/lib/days';
import { durationParts, formatVolume, weekRange } from '@/lib/share-cards';

import { CardText, EDGE, Figure, INK, inter, Label, Lockup, withAlpha, type CardData } from './card-parts';

const WIDTH = 304;
const NODE = 30;

/** The week the workout was in, as Today's This Week has it: the days trained and the count. */
export function WeekCard({ data }: { data: CardData }) {
  const { week, unit, accent } = data;
  if (!week) return null;
  const letters = weekdayNames('narrow');
  const trained = week.days.flatMap((d, i) => (d.state === 'trained' ? [i] : []));
  const at = (i: number) => (i * WIDTH) / 6;
  const stats: { label: string; parts: [string, string | null][] }[] = [
    ...(week.volume_kg > 0
      ? [{ label: 'Volume', parts: [[formatVolume(week.volume_kg, unit), unit]] as [string, string][] }]
      : []),
    { label: 'Time', parts: durationParts(week.seconds) },
    { label: 'Sets', parts: [[String(week.set_count), null]] },
  ];

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <Label>{week.current ? 'This week' : weekRange(week.weekStart)}</Label>
        {week.current && <Label>{weekRange(week.weekStart)}</Label>}
      </View>

      <View style={styles.count}>
        <CardText style={[inter('800'), styles.trained]}>{week.trained}</CardText>
        {week.planned > 0 && <CardText style={[inter('700'), styles.of]}>{`of ${week.planned}`}</CardText>}
      </View>
      <CardText style={[inter('700'), styles.days]}>{week.planned > 0 ? 'days' : week.trained === 1 ? 'day trained' : 'days trained'}</CardText>

      <View style={styles.path}>
        <View style={styles.track} />
        {trained.length > 1 && (
          <View
            style={[
              styles.track,
              {
                left: at(trained[0]),
                width: at(trained[trained.length - 1]) - at(trained[0]),
                backgroundColor: withAlpha(accent.dark, 0.6),
              },
            ]}
          />
        )}
        {week.days.map((day, i) => (
          <View key={i} style={[styles.day, { left: at(i) - 23 }]}>
            <View style={styles.nodeBox}>
              {day.state === 'trained' && day.shared && (
                <View style={[styles.halo, { backgroundColor: withAlpha(accent.dark, 0.24) }]} />
              )}
              {day.state === 'trained' ? (
                <View style={[styles.node, { backgroundColor: accent.dark }]}>
                  <Icon ios="checkmark" android="check" size={14} color="#FFFFFF" weight="heavy" />
                </View>
              ) : day.state === 'planned' ? (
                <View style={[styles.node, styles.planned]} />
              ) : (
                <View style={styles.rest} />
              )}
            </View>
            <CardText style={[inter('600'), styles.letter]}>{letters[i]}</CardText>
            <CardText style={[inter('700'), styles.dayName]} numberOfLines={1}>
              {day.state === 'trained' ? day.name : ''}
            </CardText>
          </View>
        ))}
      </View>

      <View style={styles.stats}>
        {stats.map((stat) => (
          <View key={stat.label} style={styles.stat}>
            <Label>{stat.label}</Label>
            <Figure parts={stat.parts} size={22} />
          </View>
        ))}
      </View>

      <View style={styles.footer}>
        <Lockup color="rgba(255, 255, 255, 0.85)" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, backgroundColor: INK, paddingHorizontal: EDGE, paddingTop: 30, paddingBottom: 24 },
  top: { flexDirection: 'row', justifyContent: 'space-between' },
  count: { flexDirection: 'row', alignItems: 'baseline', gap: 12, marginTop: 40 },
  // The padding gives back the tracking iOS takes off after the last digit, which clips it; the margin keeps the layout.
  trained: {
    fontSize: 140,
    lineHeight: 138,
    letterSpacing: -9.8,
    paddingRight: 9.8,
    marginRight: -9.8,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  of: { fontSize: 44, letterSpacing: -1.3, color: 'rgba(255, 255, 255, 0.42)' },
  days: { marginTop: 8, fontSize: 20, letterSpacing: -0.2, color: 'rgba(255, 255, 255, 0.86)' },
  path: { width: WIDTH, height: 92, marginTop: 'auto' },
  track: {
    position: 'absolute',
    left: 0,
    width: WIDTH,
    top: 14,
    height: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  day: { position: 'absolute', top: 0, width: 46, alignItems: 'center' },
  nodeBox: { width: 42, height: NODE, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 42, height: 42, borderRadius: 21 },
  node: { width: NODE, height: NODE, borderRadius: NODE / 2, alignItems: 'center', justifyContent: 'center' },
  planned: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255, 255, 255, 0.32)', backgroundColor: INK },
  rest: { width: 10, height: 10, borderRadius: 5, backgroundColor: 'rgba(255, 255, 255, 0.24)' },
  letter: { marginTop: 12, fontSize: 10, color: 'rgba(255, 255, 255, 0.5)' },
  dayName: { marginTop: 3, height: 15, fontSize: 11, color: '#FFFFFF', maxWidth: 46 },
  stats: { flexDirection: 'row', gap: 20, marginTop: 40 },
  stat: { flex: 1, gap: 7 },
  footer: { marginTop: 'auto', paddingTop: 24 },
});
