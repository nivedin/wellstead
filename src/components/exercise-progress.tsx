import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { Menu } from '@/components/menu';
import { ProgressChart } from '@/components/progress-chart';
import { Segmented } from '@/components/segmented';
import { radius, spacing, useColors } from '@/constants/theme';
import type { ExerciseSession } from '@/db/exercises';
import type { ExerciseKind, Unit, WorkoutSet } from '@/db/types';
import { fadeIn } from '@/lib/motion';
import { useSheetParams } from '@/lib/sheet-route';
import {
  metricsFor,
  metricTitles,
  metricUnits,
  points,
  rangeBounds,
  rangeTitles,
  summarize,
  topSets,
  type Metric,
  type Point,
  type Range,
  type SetRecord,
} from '@/lib/progress';
import { signedWeight } from '@/lib/set-format';
import { formatDuration, toDisplayWeight } from '@/lib/units';

type Props = { kind: ExerciseKind; history: ExerciseSession[]; unit: Unit };

const ranges: Range[] = ['month', 'half', 'year'];
const rangeSince: Record<Range, string> = { month: 'past month', half: 'past 6 months', year: 'past year' };

/** A metric's value with its unit, rounded for reading: "116.7 kg", "12 reps", "1:30". */
function formatValue(value: number, metric: Metric, unit: Unit): { number: string; unit: string } {
  switch (metricUnits[metric]) {
    case 'weight':
      return { number: String(Math.round(toDisplayWeight(value, unit) * 10) / 10), unit };
    case 'reps':
      return { number: String(Math.round(value)), unit: 'reps' };
    case 'seconds':
      return { number: formatDuration(value), unit: '' };
  }
}

function formatAxis(value: number, metric: Metric, unit: Unit): string {
  if (metricUnits[metric] === 'seconds') return formatDuration(value);
  const v = metricUnits[metric] === 'weight' ? toDisplayWeight(value, unit) : value;
  return v >= 10_000 ? `${Math.round(v / 1000)}k` : String(Math.round(v));
}

const shortDate = (ms: number, year = false) =>
  new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }) });

/** The Progress tab: one measure over time, and the best sets ever. */
export function ExerciseProgress({ kind, history, unit }: Props) {
  const c = useColors();
  const sheet = useSheetParams();
  const [metric, setMetric] = useState<Metric>(metricsFor[kind][0]);
  const [range, setRange] = useState<Range>('month');
  const [offset, setOffset] = useState(0);
  const [scrubbed, setScrubbed] = useState<Point | null>(null);

  const sessions = history.map((s) => ({ ...s, at: s.ended_at }));
  // Fixed for the life of the screen, so windows don't shift under the finger.
  const [now] = useState(Date.now);
  const bounds = rangeBounds(range, offset, now);
  const current = points(sessions, metric, bounds);
  const previous = points(sessions, metric, rangeBounds(range, offset + 1, now));
  const { best, change } = summarize(current, previous);
  const oldest = sessions.at(-1)?.at ?? now;
  const shown = scrubbed?.value ?? best;
  const value = shown != null ? formatValue(shown, metric, unit) : null;
  const records = topSets(sessions, kind);

  return (
    <Animated.View entering={fadeIn(200)} style={styles.wrap}>
      <View style={styles.top}>
        <View style={styles.headline}>
          <Menu
            title="Measure"
            actions={metricsFor[kind].map((m) => ({
              title: metricTitles[m],
              selected: m === metric,
              onPress: () => setMetric(m),
            }))}>
            <View style={styles.metric}>
              <Text style={[styles.metricTitle, { color: c.textSecondary }]}>
                {(scrubbed ? '' : 'Best ') + metricTitles[metric]}
              </Text>
              <Icon ios="chevron.down" android="expand_more" size={14} color={c.textSecondary} />
            </View>
          </Menu>
          <Text style={[styles.value, { color: c.text }]}>
            {value ? value.number : '–'}
            {value?.unit ? <Text style={[styles.valueUnit, { color: c.textSecondary }]}> {value.unit}</Text> : null}
          </Text>
          {scrubbed ? (
            <Text style={[styles.note, { color: c.textSecondary }]}>{shortDate(scrubbed.at, true)}</Text>
          ) : change != null ? (
            <Change change={change} since={rangeSince[range]} />
          ) : (
            <Text style={styles.note}> </Text>
          )}
        </View>

        <View style={styles.ranges}>
          <Segmented
            options={ranges.map((r) => ({ value: r, title: rangeTitles[r] }))}
            value={range}
            onChange={(r) => {
              setRange(r);
              setOffset(0);
            }}
          />
        </View>
      </View>

      <View style={styles.period}>
        <Pressable
          hitSlop={12}
          accessibilityLabel="Earlier"
          disabled={bounds.start <= oldest}
          onPress={() => setOffset(offset + 1)}
          style={{ opacity: bounds.start <= oldest ? 0.25 : 1 }}>
          <Icon ios="chevron.left" android="chevron_left" size={18} color={c.text} />
        </Pressable>
        <Text style={[styles.periodTitle, { color: c.text }]}>
          {shortDate(bounds.start, new Date(bounds.start).getFullYear() !== new Date(bounds.end - 1).getFullYear())} –{' '}
          {shortDate(bounds.end - 1, true)}
        </Text>
        <Pressable
          hitSlop={12}
          accessibilityLabel="Later"
          disabled={offset === 0}
          onPress={() => setOffset(offset - 1)}
          style={{ opacity: offset === 0 ? 0.25 : 1 }}>
          <Icon ios="chevron.right" android="chevron_right" size={18} color={c.text} />
        </Pressable>
      </View>

      <View>
        <ProgressChart
          points={current}
          bounds={bounds}
          formatAxis={(v) => formatAxis(v, metric, unit)}
          onSelect={setScrubbed}
          onOpen={(p) => router.push({ pathname: '/history/[id]', params: { id: p.workout_id, ...sheet } })}
        />
        {current.length === 0 && (
          <Text
            pointerEvents="none"
            // On the page's colour, so a grid line stops either side of it and doesn't strike it through.
            style={[styles.empty, { color: c.textSecondary, backgroundColor: c.background }]}>
            No workouts
          </Text>
        )}
      </View>

      {records.length > 0 && (
        <View style={styles.records}>
          <Text style={[styles.sectionTitle, { color: c.text }]}>Personal Records</Text>
          {records.map((r, i) => (
            <RecordRow key={`${r.workout_id}${i}`} record={r} rank={i} kind={kind} unit={unit} />
          ))}
        </View>
      )}
    </Animated.View>
  );
}

function Change({ change, since }: { change: number; since: string }) {
  const c = useColors();
  const up = change >= 0;
  const color = up ? c.positive : c.destructive;
  return (
    <View style={styles.changeRow}>
      <View style={[styles.change, { backgroundColor: c.surface }]}>
        <Icon
          ios={up ? 'arrowtriangle.up.fill' : 'arrowtriangle.down.fill'}
          android={up ? 'arrow_drop_up' : 'arrow_drop_down'}
          size={12}
          color={color}
        />
        <Text style={[styles.changeText, { color }]}>
          {Math.abs(Math.round(change * 100))}% {since}
        </Text>
      </View>
    </View>
  );
}

const medals = [
  'linear-gradient(145deg, #FBE29A, #D9A53A 55%, #A9761C)',
  'linear-gradient(145deg, #F4F5F8, #B9BDC6 55%, #858A95)',
  'linear-gradient(145deg, #F6C79A, #C98245 55%, #8E5126)',
];

/** Gold, silver or bronze, drawn as a small struck coin with its rank. */
function Medal({ rank }: { rank: number }) {
  return (
    <View style={[styles.medal, { experimental_backgroundImage: medals[rank] }]}>
      <View style={styles.medalRim}>
        <Text style={styles.medalRank}>{rank + 1}</Text>
      </View>
    </View>
  );
}

function RecordRow({
  record,
  rank,
  kind,
  unit,
}: {
  record: SetRecord<WorkoutSet>;
  rank: number;
  kind: ExerciseKind;
  unit: Unit;
}) {
  const c = useColors();
  const sheet = useSheetParams();
  const [open, setOpen] = useState(false);
  const { set } = record;
  const weight = set.weight_kg != null ? toDisplayWeight(set.weight_kg, unit) : null;

  const main =
    kind === 'duration'
      ? { number: formatDuration(set.seconds ?? 0), unit: '' }
      : kind === 'weight_reps'
        ? { number: `${weight ?? 0} × ${set.reps ?? 0}`, unit }
        : { number: String(set.reps ?? 0), unit: 'reps' };
  const added = kind === 'bodyweight_reps' && set.weight_kg ? signedWeight(set.weight_kg, unit, true) : null;
  const extra = added && `${added} ${unit}`;

  return (
    <Animated.View layout={LinearTransition.duration(200)} style={[styles.record, { backgroundColor: c.surface }]}>
      <Pressable accessibilityRole="button" onPress={() => setOpen(!open)} style={styles.recordRow}>
        <Text style={[styles.recordValue, { color: c.text }]}>
          {main.number}
          {main.unit ? <Text style={[styles.recordUnit, { color: c.textSecondary }]}> {main.unit}</Text> : null}
          {extra ? (
            <Text style={[styles.recordUnit, { color: c.textSecondary }]}>
              {'  '}
              {extra}
            </Text>
          ) : null}
        </Text>
        <Medal rank={rank} />
        <View style={styles.fill} />
        <Text style={[styles.recordDate, { color: c.text }]}>{shortDate(record.at, true)}</Text>
        <Icon
          ios={open ? 'chevron.up' : 'chevron.down'}
          android={open ? 'expand_less' : 'expand_more'}
          size={16}
          color={c.textSecondary}
        />
      </Pressable>
      {open && (
        <Animated.View entering={fadeIn(180)}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/history/[id]', params: { id: record.workout_id, ...sheet } })}
            style={[styles.recordWorkout, { borderTopColor: c.separator }]}>
            <Text style={[styles.recordWorkoutName, { color: c.accent }]} numberOfLines={1}>
              {record.workout_name}
            </Text>
            <Icon ios="chevron.right" android="chevron_right" size={16} color={c.accent} />
          </Pressable>
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  fill: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  headline: { flex: 1, gap: 2 },
  // Padded to a 44pt target, and pulled back to sit where it did.
  metric: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingVertical: 14,
    marginVertical: -12,
  },
  metricTitle: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  value: { fontSize: 40, fontWeight: '700', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  valueUnit: { fontSize: 20, fontWeight: '600', letterSpacing: 0 },
  note: { fontSize: 13, fontWeight: '600', paddingVertical: 3 },
  changeRow: { flexDirection: 'row' },
  change: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingLeft: 4,
    paddingRight: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  changeText: { fontSize: 13, fontWeight: '700' },
  ranges: { width: 156 },
  period: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  periodTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    fontVariant: ['tabular-nums'],
  },
  empty: {
    position: 'absolute',
    top: 80,
    alignSelf: 'center',
    paddingHorizontal: spacing.sm,
    fontSize: 15,
    fontWeight: '600',
  },
  records: { gap: spacing.sm, marginTop: spacing.sm },
  sectionTitle: { fontSize: 22, fontWeight: '700', letterSpacing: -0.2, marginBottom: spacing.xs },
  record: { borderRadius: radius.group, borderCurve: 'continuous', overflow: 'hidden' },
  recordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    minHeight: 60,
  },
  recordValue: { fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  recordUnit: { fontSize: 14, fontWeight: '600' },
  recordDate: { fontSize: 15, fontWeight: '600' },
  recordWorkout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  recordWorkoutName: { flex: 1, fontSize: 16, fontWeight: '600' },
  medal: {
    width: 28,
    height: 28,
    borderRadius: 14,
    padding: 2.5,
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.25)',
  },
  medalRim: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  medalRank: { fontSize: 13, fontWeight: '800', color: 'rgba(60, 35, 5, 0.75)' },
});
