import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { equipmentLabel, withoutEquipment } from '@/lib/labels';
import { fitCount, setParts, statsLine } from '@/lib/share-cards';

import { CardText, cardDate, EDGE, inter, Lockup, PAPER, recordsLabel, titleSize, type CardData } from './card-parts';

/** Room kept under the exercises that fit for the line saying how many didn't. */
const MORE = 30;

/** Every exercise and set on paper, as many as fit at a size that reads, then how many more. */
export function FullWorkoutCard({ data }: { data: CardData }) {
  const { workout, summary, unit, accent } = data;
  const exercises = workout.exercises.filter((e) => e.sets.length > 0);
  const [shown, setShown] = useState<number | null>(null);
  const room = useRef<number | null>(null);
  const bottoms = useRef<number[]>([]);

  // Laid out in full once, clipped, to measure; then cut to what fits.
  const settle = () => {
    if (shown !== null || room.current == null || exercises.some((_, i) => bottoms.current[i] == null)) return;
    setShown(fitCount(bottoms.current.slice(0, exercises.length), room.current, MORE));
  };
  const list = shown === null ? exercises : exercises.slice(0, shown);
  const time = new Date(summary.started_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const size = titleSize(summary.name, 44);

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <Lockup color={accent.light} />
        <CardText style={[inter('600'), styles.when]}>{`${cardDate(summary.started_at)} · ${time}`}</CardText>
      </View>
      <CardText style={[inter('800'), styles.name, { fontSize: size, lineHeight: size * 1.05 }]} numberOfLines={2}>
        {summary.name}
      </CardText>
      <CardText style={[inter('500'), styles.meta]}>{statsLine(summary, unit)}</CardText>

      <View
        style={styles.list}
        onLayout={(e) => {
          room.current = e.nativeEvent.layout.height;
          settle();
        }}>
        {list.map(({ id, exercise, sets }, index) => (
          <View
            key={id}
            style={styles.exercise}
            onLayout={(e) => {
              bottoms.current[index] = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
              settle();
            }}>
            <View style={styles.exerciseTop}>
              <CardText style={[inter('700'), styles.exerciseName]} numberOfLines={1}>
                {withoutEquipment(exercise.name)}
              </CardText>
              <CardText style={[inter('500'), styles.equipment]}>{equipmentLabel[exercise.equipment]}</CardText>
            </View>
            <View style={styles.sets}>
              {sets.map((set) => {
                const record = summary.record_set_ids.includes(set.id);
                const shownIn = exercise.unit ?? unit;
                const { weight, rest } = setParts(set, exercise.kind, shownIn);
                const color = record ? accent.light : set.tag === 'warmup' ? PAPER.warmup : '#2E2C2A';
                return (
                  <View key={set.id} style={styles.set}>
                    {record && <View style={[styles.dot, { backgroundColor: accent.light }]} />}
                    <CardText style={[inter(record ? '700' : '500'), styles.setText, { color }]}>
                      {weight && (
                        <>
                          {weight}
                          <CardText style={styles.unit}>{shownIn}</CardText>{' '}
                        </>
                      )}
                      {rest}
                    </CardText>
                  </View>
                );
              })}
            </View>
          </View>
        ))}
        {shown !== null && shown < exercises.length && (
          <CardText style={[inter('600'), styles.more]}>{`+${exercises.length - shown} more`}</CardText>
        )}
      </View>

      {summary.record_count > 0 && (
        <View style={styles.records}>
          <View style={[styles.dot, { backgroundColor: accent.light }]} />
          <CardText style={[inter('600'), styles.recordsText, { color: accent.light }]}>
            {recordsLabel(summary.record_count)}
          </CardText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, backgroundColor: PAPER.page, paddingHorizontal: EDGE, paddingTop: 28, paddingBottom: 26 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  when: { fontSize: 11, color: PAPER.soft },
  name: { marginTop: 22, color: PAPER.ink, letterSpacing: -1.5 },
  meta: { marginTop: 10, fontSize: 13, color: PAPER.soft, fontVariant: ['tabular-nums'] },
  list: { flex: 1, marginTop: 18, overflow: 'hidden', borderTopWidth: 1, borderTopColor: PAPER.line },
  exercise: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: PAPER.line },
  exerciseTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  exerciseName: { flexShrink: 1, fontSize: 14, color: PAPER.ink },
  equipment: { fontSize: 11, color: PAPER.soft },
  sets: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 3, marginTop: 5 },
  set: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  setText: { fontSize: 12.5, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 10 },
  more: { marginTop: 10, fontSize: 12, color: PAPER.soft },
  records: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 },
  recordsText: { fontSize: 11 },
});
