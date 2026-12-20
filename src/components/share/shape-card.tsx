import { StyleSheet, View } from 'react-native';

import { withoutEquipment } from '@/lib/labels';
import { shapeBars, statsLine, type ShapeBar } from '@/lib/share-cards';

import { CardText, cardDate, EDGE, INK, inter, Label, Lockup, titleSize, type CardData } from './card-parts';

const WIDTH = 304;
const TALLEST = 236;
/** Exercises named and numbered: the rest still draw their bars. */
const NAMED = 8;

/** The workout's shape: a bar a set, weight times reps, grouped by exercise, records in the accent. */
export function ShapeCard({ data }: { data: CardData }) {
  const { workout, summary, unit, accent } = data;
  const exercises = workout.exercises.filter((e) => e.sets.length > 0);
  const bars = shapeBars(exercises, summary.record_set_ids);
  const groups = exercises.length;
  const tallest = Math.max(1, ...bars.map((b) => b.value ?? 0));

  // As wide as the bars can be, up to 9: tighter gaps once there are many.
  const fit = (inner: number, outer: number) =>
    (WIDTH - (bars.length - groups) * inner - (groups - 1) * outer) / bars.length;
  const [inner, outer] = fit(5, 16) >= 3 ? [5, 16] : [2, 8];
  const width = Math.max(2, Math.min(9, fit(inner, outer)));
  const total = bars.length * width + (bars.length - groups) * inner + (groups - 1) * outer;

  const placed: (ShapeBar & { x: number })[] = [];
  for (const [i, bar] of bars.entries()) {
    const after = placed[i - 1];
    placed.push({
      ...bar,
      x: after ? after.x + width + (bar.group === after.group ? inner : outer) : (WIDTH - total) / 2,
    });
  }
  const middles = exercises.map((_, group) => {
    const own = placed.filter((b) => b.group === group);
    return (own[0].x + own[own.length - 1].x + width) / 2;
  });
  const size = titleSize(summary.name, 44);
  const named = exercises.slice(0, groups > NAMED ? NAMED - 1 : NAMED);

  return (
    <View style={styles.card}>
      <Label>{cardDate(summary.started_at)}</Label>
      <CardText style={[inter('800'), styles.name, { fontSize: size, lineHeight: size * 1.05 }]} numberOfLines={2}>
        {summary.name}
      </CardText>
      <CardText style={[inter('500'), styles.meta]}>{statsLine(summary, unit)}</CardText>

      <View style={styles.chart}>
        <View style={styles.baseline} />
        {placed.map((bar, i) => (
          <View
            key={i}
            style={[
              styles.bar,
              {
                left: bar.x,
                width,
                height: bar.value == null ? 6 : Math.max(6, Math.round((bar.value / tallest) * TALLEST)),
                backgroundColor: bar.record ? accent.dark : 'rgba(255, 255, 255, 0.88)',
                opacity: bar.value == null ? 0.4 : 1,
              },
            ]}
          />
        ))}
        {middles.slice(0, NAMED).map((middle, group) => (
          <CardText key={group} style={[inter('600'), styles.number, { left: middle - 10 }]}>
            {group + 1}
          </CardText>
        ))}
      </View>

      <View style={styles.legend}>
        {named.map((e, group) => (
          <View key={e.id} style={styles.legendItem}>
            <CardText style={[inter('500'), styles.legendNumber]}>{group + 1}</CardText>
            <CardText style={[inter('500'), styles.legendName]} numberOfLines={1}>
              {withoutEquipment(e.exercise.name)}
            </CardText>
          </View>
        ))}
        {groups > named.length && (
          <View style={styles.legendItem}>
            <CardText style={[inter('500'), styles.legendName]}>{`+${groups - named.length} more`}</CardText>
          </View>
        )}
      </View>

      <View style={styles.footer}>
        <Lockup color="rgba(255, 255, 255, 0.85)" />
        {summary.record_count > 0 && (
          <View style={styles.key}>
            <View style={[styles.keySwatch, { backgroundColor: accent.dark }]} />
            <CardText style={[inter('600'), styles.keyText]}>New record</CardText>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, backgroundColor: INK, paddingHorizontal: EDGE, paddingTop: 30, paddingBottom: 24 },
  name: { marginTop: 8, color: '#FFFFFF', letterSpacing: -1.5 },
  meta: { marginTop: 10, fontSize: 13, color: 'rgba(255, 255, 255, 0.72)', fontVariant: ['tabular-nums'] },
  chart: { width: WIDTH, height: TALLEST + 52, marginTop: 'auto' },
  baseline: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 22,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  bar: {
    position: 'absolute',
    bottom: 26,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    borderBottomLeftRadius: 1,
    borderBottomRightRadius: 1,
  },
  number: {
    position: 'absolute',
    bottom: 0,
    width: 20,
    textAlign: 'center',
    fontSize: 10,
    color: 'rgba(255, 255, 255, 0.5)',
  },
  legend: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginTop: 22 },
  legendItem: { width: '50%', flexDirection: 'row', gap: 8, paddingRight: 12 },
  legendNumber: { width: 12, fontSize: 11, color: 'rgba(255, 255, 255, 0.5)', fontVariant: ['tabular-nums'] },
  legendName: { flexShrink: 1, fontSize: 11, color: 'rgba(255, 255, 255, 0.72)' },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 'auto',
    paddingTop: 22,
  },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  keySwatch: { width: 8, height: 8, borderRadius: 2 },
  keyText: { fontSize: 11, color: 'rgba(255, 255, 255, 0.72)' },
});
