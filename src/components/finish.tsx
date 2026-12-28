import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { BestRow } from '@/components/page/best-row';
import type { Gain, Reading } from '@/components/page/mass';
import { usePage } from '@/components/page/page';
import { tookFact, type Fact } from '@/components/past/came-to';
import { EDGE, Section, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import type { WorkoutRecap } from '@/db/recap';
import type { Unit } from '@/db/types';
import type { FinishExercise, FinishRecord } from '@/db/workouts';
import type { FinishPage } from '@/lib/finish-page';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { inBrackets, withoutEquipment } from '@/lib/labels';
import { setChange, workChange } from '@/lib/set-change';
import { formatSetWithUnit } from '@/lib/set-format';
import { toDisplayWeight } from '@/lib/units';

type Finished = Pick<FinishPage, 'summary' | 'recap'>;
type CameTo = {
  total: Reading;
  counted?: { to: number; say: (value: number) => string };
  gain: Gain | null;
  facts: Fact[];
};

/** What a workout came to: the weight lifted, or without any the reps, or the time. */
export function cameTo({ summary, recap: { measure, trend } }: Finished, unit: Unit): CameTo {
  const value = trend.at(-1)?.value ?? 0;
  const took = tookFact(Math.max(60, summary.seconds));
  const timed = value === 0 || measure === 'seconds';
  const say = (n: number) => Math.round(n).toLocaleString();
  const to = measure === 'volume' ? toDisplayWeight(value, unit) : value;
  const its = measure === 'volume' ? unit : value === 1 ? 'rep' : 'reps';
  const change = !timed && trend.length > 1 ? workChange(value, trend[trend.length - 2].value, measure, unit) : null;
  const records = summary.record_count;
  return {
    total: timed ? { figure: took.figure, unit: took.what } : { figure: say(to), unit: its },
    counted: timed ? undefined : { to, say },
    // Its unit is over it.
    gain: change && { text: change.better === null ? 'Same' : change.text.replace(/\s\D+$/, ''), better: change.better === true },
    facts: [
      ...(timed ? [] : [took]),
      { figure: String(summary.set_count), what: summary.set_count === 1 ? 'set' : 'sets' },
      ...(records > 0 ? [{ figure: String(records), what: records === 1 ? 'new record' : 'new records', lit: true }] : []),
    ],
  };
}

/** Which one it was, and its day, where another page has its bar. */
export function Top({ number, at }: { number: number; at: number }) {
  const c = useColors();
  const paper = usePaper();
  const { top } = usePage();
  return (
    <View style={[styles.top, { top }]}>
      <Icon ios="checkmark" android="check" size={18} weight="bold" color={c.accent} />
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.text, words.strong, { color: paper.ink }]}>
        Workout {number.toLocaleString()}
      </Text>
      <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.text, styles.far, { color: paper.dim }]}>
        {new Date(at).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
      </Text>
    </View>
  );
}

/** Each exercise's best set. */
export function BestSets({ summary, recap, unit }: Finished & { unit: Unit }) {
  if (summary.exercises.length === 0) return null;
  return (
    <Section wide title="Exercises" detail="Best Set">
      <View style={styles.rows}>
        {summary.exercises.map((exercise) => (
          <ExerciseRow
            key={exercise.id}
            exercise={exercise}
            before={recap.before[exercise.exercise_id]}
            record={exercise.record ? summary.records.find((r) => r.exercise_id === exercise.exercise_id) : undefined}
            unit={unit}
          />
        ))}
      </View>
    </Section>
  );
}

type RowProps = {
  exercise: FinishExercise;
  before: WorkoutRecap['before'][string] | undefined;
  record: FinishRecord | undefined;
  unit: Unit;
};

/** An exercise's best set and sets, and what it did against the time before, or for a record, the best it beat. */
function ExerciseRow({ exercise, before, record, unit }: RowProps) {
  const c = useColors();
  const shownIn = exercise.unit ?? unit;
  const last = record?.before ?? before ?? null;
  const change = exercise.best && setChange(exercise.best, last, exercise.kind, shownIn);
  // The same again goes without saying.
  const news = change && (change.better !== null || !last) ? change : null;
  const sets = `${exercise.set_count} ${exercise.set_count === 1 ? 'set' : 'sets'}`;
  return (
    <BestRow
      name={withoutEquipment(exercise.name)}
      under={[inBrackets(exercise.name), sets].filter(Boolean).join(' · ')}
      record={!!exercise.record}
      figure={exercise.best ? formatSetWithUnit(exercise.best, exercise.kind, shownIn) : '–'}>
      {news && (
        <>
          <Text style={news.better && [words.strong, { color: c.accent }]}>{news.text}</Text>
          {record && ` · was ${formatSetWithUnit(record.before, record.kind, shownIn)}`}
        </>
      )}
    </BestRow>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: EDGE, right: EDGE, height: 48, flexDirection: 'row', alignItems: 'center', gap: 7 },
  far: { marginLeft: 'auto' },
  rows: { marginTop: -7 },
});
