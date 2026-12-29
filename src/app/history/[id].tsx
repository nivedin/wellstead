import { useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';

import { useConfirm } from '@/components/confirm';
import { useToWorkout } from '@/components/glide/to-workout';
import { usePaper } from '@/components/one/paper';
import type { Reading } from '@/components/page/mass';
import { More, Page, PageScroll } from '@/components/page/page';
import { CameTo, tookFact, type Fact } from '@/components/past/came-to';
import { Entry } from '@/components/past/entry';
import { Pulse } from '@/components/past/pulse';
import { momentsAcross, Timeline } from '@/components/past/timeline';
import { EDGE, HEADING_SCALE, Meter, PR, Section, words } from '@/components/tabs/parts';
import { hour12 } from '@/components/time-sheet';
import { workoutActions } from '@/components/workout-menu';
import { AiReviewEntry } from '@/components/workout-review/entry';
import type { Unit } from '@/db/types';
import { useActiveWorkout, useQuery, useSettings } from '@/db/use-query';
import { getFinishSummary, getWorkoutDetail, type FinishSummary, type WorkoutDetail } from '@/db/workouts';
import { exerciseTimes } from '@/lib/exercise-time';
import type { HeartSample } from '@/lib/heart';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { muscleLabel, withoutEquipment } from '@/lib/labels';
import { muscleSplit } from '@/lib/muscle-split';
import { setTitle } from '@/lib/one/words';
import { beadsOf, momentOf, momentsOf, readSet, type Read } from '@/lib/past-workout';
import { isWorkoutOpen } from '@/lib/open-workout';
import { formatReminderTime, formatTimeSpan } from '@/lib/reminder-times';
import { supersetLabels } from '@/lib/set-format';
import { past, reading, standOf } from '@/lib/tabs/stand';
import { formatHoursMinutes, toDisplayWeight } from '@/lib/units';
import { useLeave } from '@/lib/use-leave';
import { useSettled } from '@/lib/use-settled';
import { useWorkoutHeart } from '@/lib/use-workout-heart';

/** A finished workout: what it came to, the whole of it as a line in time, and every set. */
export default function PastWorkoutScreen() {
  const db = useSQLiteContext();
  const { id } = useLocalSearchParams<{ id: string }>();
  const workout = useQuery((db) => getWorkoutDetail(db, id), [id]);
  const summary = useQuery((db) => getFinishSummary(db, id), [id]);
  const settings = useSettings();
  const active = useActiveWorkout();
  const heart = useWorkoutHeart(workout ?? undefined, settings);
  const [confirm, confirmSheet] = useConfirm();
  const toWorkout = useToWorkout();

  // Deleted, here or from its menu, or not finished: there's nothing to show, so back to the list.
  useLeave(workout === null || summary === null);

  // Opened from one that's running, that's what it's closed back to.
  const [apart] = useState(() => !isWorkoutOpen());

  if (!workout || !summary || !settings) return <Page title="" />;
  return (
    <Page
      title={workout.name}
      running={apart}
      actions={
        <More
          actions={workoutActions({ db, workoutId: id, canCopy: active === null, confirm, carry: toWorkout.starts(workout.name) })}
        />
      }>
      <PageScroll>
        <Whole workout={workout} summary={summary} unit={settings.unit} heart={heart} />
      </PageScroll>
      {confirmSheet}
    </Page>
  );
}

const slide = LinearTransition.duration(220);
/** How long a finger stays on an exercise before the body turns to it, in ms. */
const SETTLES = 200;

type WholeProps = { workout: WorkoutDetail; summary: FinishSummary; unit: Unit; heart: HeartSample[] | null };

function Whole({ workout, summary, unit, heart }: WholeProps) {
  const paper = usePaper();
  const { width } = useWindowDimensions();
  const wide = width - 2 * EDGE;
  const { started_at: from, name, notes, exercises } = workout;
  const to = summary.ended_at;
  const records = useMemo(() => new Set(summary.record_set_ids), [summary]);
  const labels = supersetLabels(exercises);
  const times = exerciseTimes(workout);
  const split = muscleSplit(exercises);

  const beads = useMemo(() => beadsOf(workout, records), [workout, records]);
  const moments = useMemo(
    () => momentsOf(from, to, momentsAcross(wide), beads, heart ?? []),
    [from, to, wide, beads, heart],
  );

  // ---- The moment a finger's on
  const [read, setRead] = useState<Read | null>(null);
  const moment = read ? moments[read.moment] : undefined;
  const at = read && read.bead !== null ? beads[read.bead] : undefined;
  const entry = at && exercises[at.exercise];
  const set = at && entry?.sets[at.set];
  const clock = (ms: number) => {
    const d = new Date(ms);
    return formatReminderTime({ hour: d.getHours(), minute: d.getMinutes() }, hour12);
  };

  // ---- How the body stands: for all of it, or for the exercise that's read
  const whole = useMemo(
    () =>
      standOf(
        exercises.map((e) => ({ ...e.exercise, sets: e.sets.filter((s) => s.tag !== 'warmup').length })),
        past,
      ),
    [exercises],
  );
  const one = entry?.exercise;
  // The body waits for the finger to stay: along a superset it would turn round and back with every set.
  const about = useSettled(one, SETTLES);
  const stand = useMemo(() => (about ? standOf([{ ...about, sets: 1 }], reading) : whole), [about, whole]);
  const facing = useMemo(() => ({ radians: stand.facing }), [stand]);

  // ---- What it came to
  const minutes = Math.round(summary.seconds / 60);
  const weighed = summary.volume_kg > 0;
  const total: Reading = weighed
    ? { figure: Math.round(toDisplayWeight(summary.volume_kg, unit)).toLocaleString(), unit }
    : { figure: String(minutes), unit: 'min' };
  const readings = useMemo(
    () => [
      total,
      ...beads.map((b) =>
        readSet(
          exercises[b.exercise].sets[b.set],
          exercises[b.exercise].exercise.kind,
          exercises[b.exercise].exercise.unit ?? unit,
        ),
      ),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `total` is its two words
    [total.figure, total.unit, beads, exercises, unit],
  );
  const shown = set && one ? readSet(set, one.kind, one.unit ?? unit) : total;
  const facts: Fact[] = [
    ...(weighed ? [tookFact(summary.seconds)] : []),
    { figure: String(summary.set_count), what: summary.set_count === 1 ? 'set' : 'sets' },
    ...(summary.record_count > 0
      ? [{ figure: String(summary.record_count), what: summary.record_count === 1 ? 'record' : 'records', lit: true }]
      : []),
  ];

  const started = new Date(from);
  const day = started.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(started.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
  });
  const ends = formatTimeSpan(from, to, hour12);
  const record = !!set && records.has(set.id);
  const which = set && entry && setTitle(entry.sets, set);
  const say = (i: number | null) => {
    const b = i === null ? undefined : beads[i];
    if (!b) return formatHoursMinutes(summary.seconds);
    const { bpm } = moments[momentOf(b, from, to, moments.length)];
    const e = exercises[b.exercise];
    const { figure, unit: its } = readSet(e.sets[b.set], e.exercise.kind, e.exercise.unit ?? unit);
    return [
      e.exercise.name,
      setTitle(e.sets, e.sets[b.set]),
      `${figure} ${its}`,
      b.record && 'Record',
      bpm !== null && `${bpm} beats per minute`,
      clock(b.at),
    ]
      .filter(Boolean)
      .join(', ');
  };

  return (
    <>
      <CameTo
        named={name}
        name={one ? withoutEquipment(one.name) : name}
        under={
          <>
            <Text
              maxFontSizeMultiplier={HEADING_SCALE}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              style={[words.text, styles.when, { color: paper.dim }]}>
              {which ? (heart ? which : `${which} · ${clock(at!.at)}`) : `${day} · ${ends.join(' – ')}`}
            </Text>
            {record && <PR />}
          </>
        }
        shown={shown}
        readings={readings}
        facts={facts}
        quiet={set !== undefined}
        stand={stand}
        facing={facing}
        trained={split.length > 0 ? `Trained: ${split.map(({ muscle }) => muscleLabel[muscle]).join(', ')}` : 'Body'}>
        {(heart || beads.length > 0) && (
          <View style={styles.through}>
            {heart && <Pulse heart={heart} bpm={moment && moment.bpm} clock={moment && clock(moment.at)} />}
            <Timeline
              from={from}
              to={to}
              beads={beads}
              heart={heart}
              moments={moments}
              width={wide}
              read={read}
              onRead={setRead}
              say={say}
              ends={ends}
            />
          </View>
        )}
      </CameTo>

      <AiReviewEntry workoutId={workout.id} heart={heart !== null} style={styles.review} />

      <Animated.View layout={slide} style={styles.rest}>
        {notes !== '' && <Text style={[words.text, styles.notes, { color: paper.ink }]}>{notes}</Text>}
        <View style={styles.entries}>
          {exercises.map((e) => (
            <Entry
              key={e.id}
              entry={e}
              supersetLabel={labels.get(e.id)}
              time={times.get(e.id)}
              unit={unit}
              records={records}
            />
          ))}
        </View>
        {split.length > 0 && (
          <Section wide title="Muscles">
            <View style={styles.shares}>
              {split.map(({ muscle, share }) => (
                <View
                  key={muscle}
                  accessible
                  accessibilityLabel={`${muscleLabel[muscle]}, ${Math.round(share * 100)}%`}
                  style={styles.share}>
                  <Text
                    maxFontSizeMultiplier={MAX_TEXT_SCALE}
                    numberOfLines={1}
                    style={[words.text, styles.muscle, { color: paper.ink }]}>
                    {muscleLabel[muscle]}
                  </Text>
                  <View style={styles.along}>
                    <Meter share={share / split[0].share} />
                  </View>
                  <Text
                    maxFontSizeMultiplier={MAX_TEXT_SCALE}
                    style={[words.text, words.strong, styles.percent, { color: paper.ink }]}>
                    {Math.round(share * 100)}%
                  </Text>
                </View>
              ))}
            </View>
          </Section>
        )}
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  when: { flexShrink: 1 },
  through: { marginTop: 12, paddingHorizontal: EDGE },
  review: { marginTop: 36, marginHorizontal: EDGE },
  rest: { marginTop: 56 },
  notes: { paddingHorizontal: EDGE, marginBottom: 44 },
  entries: { gap: 44 },
  shares: { marginTop: -8 },
  share: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
  muscle: { width: 104 },
  along: { flex: 1 },
  percent: { minWidth: 52, textAlign: 'right' },
});
