import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { Big, Picks } from '@/components/page/parts';
import { Section, words } from '@/components/tabs/parts';
import { Thread } from '@/components/tabs/thread';
import { useColors } from '@/constants/theme';
import type { ExerciseKind, Unit } from '@/db/types';
import { useDb } from '@/db/use-db';
import type { StatSession } from '@/lib/exercise-stats';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { ofClient } from '@/lib/of-client';
import {
  metricsFor,
  metricUnits,
  points,
  rangeBounds,
  rangeTitles,
  summarize,
  topSet,
  type Metric,
  type Range,
} from '@/lib/progress';
import { formatSetWithUnit, repsWord } from '@/lib/set-format';
import { useSheetParams } from '@/lib/sheet-route';
import { formatDuration, toDisplayWeight } from '@/lib/units';

const ranges: Range[] = ['month', 'half', 'year'];
/** What a change is on: the same time before. */
const over: Record<Range, string> = { month: 'past month', half: 'past 6 months', year: 'past year' };

/** Their names, short enough for three across. */
const titles: Record<Metric, string> = {
  e1rm: 'Est. 1RM',
  heaviest: 'Heaviest',
  volume: 'Volume',
  most_reps: 'Most Reps',
  total_reps: 'Total Reps',
  longest: 'Longest',
  total_time: 'Total Time',
};

/** Under 5% apart is drawn as a small change, and few enough workouts have a dot each. */
const LEAST = 0.05;
const DOTTED = 8;
const LINE = 150;

const dayOf = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const weekdayOf = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

/** A measure as it's read: "116.7" and "kg", "12" and "reps", "1:30". */
function read(value: number, metric: Metric, unit: Unit): { figure: string; unit?: string } {
  switch (metricUnits[metric]) {
    case 'weight': {
      const v = toDisplayWeight(value, unit);
      return { figure: metric === 'volume' ? Math.round(v).toLocaleString() : String(Math.round(v * 10) / 10), unit };
    }
    case 'reps':
      return { figure: Math.round(value).toLocaleString(), unit: repsWord(Math.round(value)) };
    case 'seconds':
      return { figure: formatDuration(value) };
  }
}

type Props = {
  kind: ExerciseKind;
  /** Newest first. */
  sessions: StatSession[];
  unit: Unit;
  width: number;
};

/** One measure over 1, 6 or 12 months: its best with how it has changed, and a line a finger reads each workout on. */
export function Progress({ kind, sessions, unit, width }: Props) {
  const db = useDb();
  const c = useColors();
  const paper = usePaper();
  const sheet = useSheetParams();
  const metrics = metricsFor[kind];
  const [metric, setMetric] = useState<Metric>(metrics[0]);
  // Kept while the page is open, so the days don't shift under a finger.
  const [now] = useState(Date.now);
  // The last six months, or the year for what hasn't been done in them.
  const [range, setRange] = useState<Range>(() =>
    points(sessions, metric, rangeBounds('half', 0, now)).length > 0 ? 'half' : 'year',
  );
  const [at, setAt] = useState<number | null>(null);

  const { current, best, change, since } = useMemo(() => {
    const current = points(sessions, metric, rangeBounds(range, 0, now));
    const { best, change } = summarize(current, points(sessions, metric, rangeBounds(range, 1, now)));
    // With nothing the same time before, it's from the first workout there is.
    const first = current[0];
    if (change === null && current.length > 1 && first.value > 0) {
      return { current, best, change: (best! - first.value) / first.value, since: `since ${dayOf(first.at)}` };
    }
    return { current, best, change, since: change === null ? '' : over[range] };
  }, [sessions, metric, range, now]);

  const doneIn = (time: Range) => sessions.some((s) => s.at >= rangeBounds(time, 0, now).start);
  // There's nothing to say of the last year: its bests and its history say the rest.
  if (!doneIn('year')) return null;

  const point = at === null ? undefined : current[at];
  const session = point && sessions.find((s) => s.workout_id === point.workout_id);
  const shown = point?.value ?? best;
  const { figure, unit: its } = shown === null ? { figure: '–' } : read(shown, metric, unit);
  const longest = current
    .map((p) => read(p.value, metric, unit).figure)
    .reduce((a, b) => (b.length > a.length ? b : a), figure);

  const percent = change === null ? 0 : Math.round(change * 100);
  const made = () => {
    if (!session) return '';
    const set = topSet(session.sets, metric);
    if (set) return formatSetWithUnit(set, kind, unit);
    const { length } = session.sets.filter((s) => s.tag !== 'warmup');
    return `${length} ${length === 1 ? 'set' : 'sets'}`;
  };
  const [said, when] = point
    ? [made(), weekdayOf(point.at)]
    : change === null
      ? ['', current.length > 0 ? dayOf(current[0].at) : doneIn(range) ? 'No weight' : 'No workouts']
      : [percent === 0 ? 'Same' : `${percent > 0 ? '+' : '−'}${Math.abs(percent)}%`, since];

  const measure = `${metric === 'e1rm' ? 'Estimated 1-rep max' : titles[metric]}, ${figure}${its ? ` ${its}` : ''}`;
  const open = (i: number) =>
    router.push({ pathname: '/history/[id]', params: { id: current[i].workout_id, ...sheet, ...ofClient(db) } });

  return (
    <Section wide title="Progress">
      {metrics.length > 1 && (
        <Picks
          label="Measure"
          options={metrics.map((value) => ({ value, title: titles[value] }))}
          value={metric}
          onChange={(next) => {
            setMetric(next);
            setAt(null);
          }}
          style={styles.measures}
        />
      )}
      <Big
        figure={figure}
        unit={its}
        width={width}
        longest={longest}
        label={[measure, said, when].filter(Boolean).join(', ')}>
        <Text
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          numberOfLines={1}
          // A drop isn't red: it's a figure like any other.
          style={[
            words.text,
            !point && percent > 0 ? [words.strong, { color: c.accent }] : { color: point ? paper.ink : paper.dim },
          ]}>
          {said || ' '}
        </Text>
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.small, { color: paper.dim }]}>
          {when || ' '}
        </Text>
      </Big>
      {sessions.length > 1 && (
        <>
          <View style={styles.line}>
            {current.length > 1 && (
              <Thread
                of={`${metric} ${range}`}
                points={current}
                width={width}
                height={LINE}
                least={LEAST}
                up={percent > 0}
                dots={current.length < DOTTED}
                from={read(current[0].value, metric, unit).figure}
                read={point ? at : null}
                onRead={setAt}
                onOpen={open}
                label={titles[metric]}
                say={(i) => {
                  const said = read(current[i].value, metric, unit);
                  return `${weekdayOf(current[i].at)}, ${said.figure}${said.unit ? ` ${said.unit}` : ''}`;
                }}
              />
            )}
          </View>
          <Picks
            label="Time"
            options={ranges.map((value) => ({ value, title: rangeTitles[value] }))}
            value={range}
            onChange={(next) => {
              setRange(next);
              setAt(null);
            }}
            spread
            style={styles.ranges}
          />
        </>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  measures: { marginTop: -6, marginBottom: 14 },
  // The line and its days, there or not, so the page stays as it is from one time to another.
  line: { marginTop: 8, minHeight: LINE + 20 },
  ranges: { marginTop: 6 },
});
