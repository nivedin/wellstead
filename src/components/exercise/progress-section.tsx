import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Segmented } from '@/components/segmented';
import { radius, spacing, useColors } from '@/constants/theme';
import type { ExerciseKind, Unit } from '@/db/types';
import type { StatSession } from '@/lib/exercise-stats';
import {
  metricsFor,
  metricUnits,
  points,
  rangeBounds,
  rangeTitles,
  summarize,
  type Metric,
  type Point,
  type Range,
} from '@/lib/progress';
import { useSheetParams } from '@/lib/sheet-route';
import { formatDuration, toDisplayWeight } from '@/lib/units';

import { ProgressLine } from './progress-line';
import { Heading } from './section';

const ranges: Range[] = ['month', 'half', 'year'];
const rangeSince: Record<Range, string> = { month: 'past month', half: 'past 6 months', year: 'past year' };

/** The tabs' names, short enough for three across. */
const metricTabs: Record<Metric, string> = {
  e1rm: 'Est. 1RM',
  heaviest: 'Heaviest',
  volume: 'Volume',
  most_reps: 'Most Reps',
  total_reps: 'Total Reps',
  longest: 'Longest',
  total_time: 'Total Time',
};

/** A metric's value with its unit, rounded for reading: "116.7 kg", "12 reps", "1:30". */
export function formatValue(value: number, metric: Metric, unit: Unit): { number: string; unit: string } {
  switch (metricUnits[metric]) {
    case 'weight': {
      const v = toDisplayWeight(value, unit);
      return { number: metric === 'volume' ? Math.round(v).toLocaleString() : String(Math.round(v * 10) / 10), unit };
    }
    case 'reps':
      return { number: String(Math.round(value)), unit: 'reps' };
    case 'seconds':
      return { number: formatDuration(value), unit: '' };
  }
}

function formatAxis(value: number, metric: Metric, unit: Unit): string {
  if (metricUnits[metric] === 'seconds') return formatDuration(value);
  const v = metricUnits[metric] === 'weight' ? toDisplayWeight(value, unit) : value;
  return v >= 10_000 ? `${Math.round(v / 1000)}k` : v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v * 10) / 10);
}

const dayTitle = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

/** One measure over 1, 6 or 12 months: its best with the change on the period before, and a line to scrub. */
export function ProgressSection({ kind, sessions, unit }: { kind: ExerciseKind; sessions: StatSession[]; unit: Unit }) {
  const c = useColors();
  const sheet = useSheetParams();
  const [metric, setMetric] = useState<Metric>(metricsFor[kind][0]);
  const [range, setRange] = useState<Range>('half');
  const [scrubbed, setScrubbed] = useState<Point | null>(null);
  // Fixed for the life of the screen, so the window doesn't shift under the finger.
  const [now] = useState(Date.now);

  const bounds = rangeBounds(range, 0, now);
  const current = points(sessions, metric, bounds);
  const previous = points(sessions, metric, rangeBounds(range, 1, now));
  const summary = summarize(current, previous);
  // Without a period before, the change runs from the window's first workout.
  const sinceFirst = summary.change == null && current.length > 1 && current[0].value > 0;
  const change = sinceFirst ? (summary.best! - current[0].value) / current[0].value : summary.change;
  const since = sinceFirst
    ? `since ${new Date(current[0].at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
    : rangeSince[range];
  const shown = scrubbed?.value ?? summary.best;
  const value = shown != null ? formatValue(shown, metric, unit) : null;
  const title = metricTabs[metric].toLocaleUpperCase();

  return (
    <View style={styles.section}>
      <Heading title="Progress" />
      {metricsFor[kind].length > 1 && (
        <Segmented
          options={metricsFor[kind].map((m) => ({ value: m, title: metricTabs[m] }))}
          value={metric}
          onChange={(m) => {
            setMetric(m);
            setScrubbed(null);
          }}
        />
      )}
      <View style={styles.headline}>
        <Text style={[styles.label, { color: c.textSecondary }]}>{scrubbed ? title : `BEST ${title}`}</Text>
        <Text style={[styles.value, { color: c.text }]}>
          {value ? value.number : '–'}
          {value?.unit ? <Text style={[styles.valueUnit, { color: c.textSecondary }]}> {value.unit}</Text> : null}
        </Text>
        <View style={styles.note}>
          {scrubbed ? (
            <Text style={[styles.noteText, { color: c.textSecondary }]}>{dayTitle(scrubbed.at)}</Text>
          ) : change != null && Math.round(change * 100) !== 0 ? (
            <>
              <Icon
                ios={change > 0 ? 'arrowtriangle.up.fill' : 'arrowtriangle.down.fill'}
                android={change > 0 ? 'arrow_drop_up' : 'arrow_drop_down'}
                size={10}
                // A drop is never red: it's information, not a telling-off.
                color={change > 0 ? c.accent : c.textSecondary}
              />
              <Text style={[styles.noteText, { color: c.textSecondary }]}>
                {Math.abs(Math.round(change * 100))}% {since}
              </Text>
            </>
          ) : null}
        </View>
      </View>
      <View>
        <ProgressLine
          points={current}
          bounds={bounds}
          formatAxis={(v) => formatAxis(v, metric, unit)}
          onSelect={setScrubbed}
          onOpen={(p) => router.push({ pathname: '/history/[id]', params: { id: p.workout_id, ...sheet } })}
        />
        {current.length === 0 && (
          <Text pointerEvents="none" style={[styles.empty, { color: c.textSecondary, backgroundColor: c.background }]}>
            No workouts
          </Text>
        )}
      </View>
      <View accessibilityRole="radiogroup" style={styles.ranges}>
        {ranges.map((r) => {
          const on = r === range;
          return (
            <Pressable
              key={r}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              hitSlop={{ top: 7, bottom: 7 }}
              onPress={() => {
                setRange(r);
                setScrubbed(null);
              }}
              style={[styles.range, on && { backgroundColor: c.surface }]}>
              <Text style={[styles.rangeText, { color: on ? c.text : c.textSecondary }]}>{rangeTitles[r]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  headline: { gap: 2 },
  label: { fontSize: 12, fontWeight: '600', letterSpacing: 0.5 },
  value: { fontSize: 40, fontWeight: '700', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  valueUnit: { fontSize: 20, fontWeight: '600', letterSpacing: 0 },
  note: { height: 20, flexDirection: 'row', alignItems: 'center', gap: 6 },
  noteText: { fontSize: 15, fontVariant: ['tabular-nums'] },
  empty: {
    position: 'absolute',
    top: 70,
    alignSelf: 'center',
    paddingHorizontal: spacing.sm,
    fontSize: 15,
    fontWeight: '600',
  },
  ranges: { flexDirection: 'row', gap: 6 },
  range: { height: 30, paddingHorizontal: 14, borderRadius: radius.pill, justifyContent: 'center' },
  rangeText: { fontSize: 13, fontWeight: '600' },
});
