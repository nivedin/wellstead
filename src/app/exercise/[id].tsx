import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useConfirm } from '@/components/confirm';
import { Ever, History } from '@/components/exercise/history';
import { HowTo, pictureHeight } from '@/components/exercise/how-to';
import { Progress } from '@/components/exercise/progress';
import { Bests, Ratio, RepRecords } from '@/components/exercise/records';
import { WorkedBody } from '@/components/exercise/worked-body';
import { usePaper } from '@/components/one/paper';
import { More, Page, PageHeading, PageScroll, usePage } from '@/components/page/page';
import { OwnRestDial, restTitle } from '@/components/rest-dial';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { unitAction } from '@/components/unit-action';
import { useColors } from '@/constants/theme';
import { listBodyWeight } from '@/db/body-weight';
import { deleteExercise, getExercise, getExerciseHistory, mergeExercise, updateExercise } from '@/db/exercises';
import type { Exercise, Unit } from '@/db/types';
import { useDb } from '@/db/use-db';
import { useQuery, useSettings, workoutTables } from '@/db/use-query';
import { exerciseClip } from '@/lib/exercise-clips';
import { exerciseCues } from '@/lib/exercise-cues';
import { pickExercises } from '@/lib/exercise-pick';
import {
  allTime,
  bodyWeightRatio,
  exerciseBests,
  recordSessions,
  repRecords,
  type StatSession,
} from '@/lib/exercise-stats';
import { equipmentLabel, howOf, kindLabel, muscleLabel, withoutEquipment } from '@/lib/labels';
import { exerciseMuscles } from '@/lib/muscle-progress';
import { ofClient } from '@/lib/of-client';
import { platesShown } from '@/lib/one/values';
import { isOlympic } from '@/lib/plates';
import { useSheetParams } from '@/lib/sheet-route';
import { platesOn } from '@/lib/table/lifter';
import { toDisplayWeight } from '@/lib/units';
import { useLeave } from '@/lib/use-leave';

export default function ExerciseDetail() {
  const db = useDb();
  const { id } = useLocalSearchParams<{ id: string }>();
  // Opened over the workout on iOS: what it opens comes up over it too, and so does the kept exercise on merging.
  const sheet = useSheetParams();
  const { width } = useWindowDimensions();
  const exercise = useQuery((db) => getExercise(db, id), [id]);
  const history = useQuery((db) => getExerciseHistory(db, id), [id], { tables: workoutTables });
  const weighIns = useQuery(listBodyWeight, [], { tables: ['body_weight'] });
  const settings = useSettings();
  const [confirm, confirmSheet] = useConfirm();
  const [restOpen, setRestOpen] = useState(false);
  const [now] = useState(Date.now);

  const stats = useMemo(() => {
    if (!exercise || !history || !weighIns) return null;
    const sessions = history.map((s) => ({ ...s, at: s.ended_at }));
    const weighed = exercise.kind === 'weight_reps';
    return {
      sessions,
      bests: exerciseBests(sessions, exercise.kind, now),
      reps: weighed ? repRecords(sessions, now) : [],
      ratio: weighed ? bodyWeightRatio(sessions, weighIns, now) : null,
      records: recordSessions(sessions, exercise.kind),
      totals: allTime(sessions, now),
    };
  }, [exercise, history, weighIns, now]);

  // No such exercise: nothing to show.
  useLeave(exercise === null);

  if (!exercise || !settings || !stats) return <Page title="">{null}</Page>;
  const { kind } = exercise;
  const { sessions, bests, reps, ratio, records, totals } = stats;
  const unit = exercise.unit ?? settings.unit;
  const own = exercise.is_custom === 1;
  const wide = width - 2 * EDGE;

  const merge = () =>
    pickExercises(
      db,
      async ([keptId]) => {
        if (!keptId) return;
        await mergeExercise(db, exercise.id, keptId);
        // Back from the kept exercise mustn't land on the one that's gone.
        router.replace({ pathname: '/exercise/[id]', params: { id: keptId, ...sheet, ...ofClient(db) } });
      },
      { merging: exercise },
    );
  const remove = async () => {
    if (!(await confirm({ title: `Delete “${exercise.name}”?`, action: 'Delete Exercise' }))) return;
    await deleteExercise(db, exercise.id);
    router.back();
  };

  return (
    <Page
      title={withoutEquipment(exercise.name)}
      actions={
        <More
          actions={[
            {
              title: 'Rest Timer',
              icon: { ios: 'timer', android: 'timer' },
              value: restTitle(exercise.rest_seconds ?? settings.default_rest_seconds),
              onPress: () => setRestOpen(true),
            },
            kind !== 'duration' &&
              unitAction(exercise.unit, settings.unit, (next) => updateExercise(db, exercise.id, { unit: next })),
            own && {
              title: 'Edit Exercise',
              icon: { ios: 'pencil', android: 'edit' },
              onPress: () => router.push({ pathname: '/exercise-new', params: { id: exercise.id, ...ofClient(db) } }),
            },
            own && { title: 'Merge Into…', icon: { ios: 'arrow.triangle.merge', android: 'merge' }, onPress: merge },
            own && {
              title: 'Delete Exercise',
              icon: { ios: 'trash', android: 'delete' },
              destructive: true,
              onPress: remove,
            },
          ]}
        />
      }>
      <PageScroll>
        <Done exercise={exercise} sessions={sessions} unit={unit} />
        {sessions.length === 0 ? (
          <None />
        ) : (
          <>
            <Progress key={kind} kind={kind} sessions={sessions} unit={unit} width={wide} />
            <Bests bests={bests} kind={kind} unit={unit} />
            {ratio && <Ratio ratio={ratio} unit={unit} width={wide} />}
            <RepRecords records={reps} unit={unit} />
            <History exerciseId={exercise.id} sessions={sessions} records={records} kind={kind} unit={unit} />
            {totals && <Ever totals={totals} kind={kind} unit={unit} />}
          </>
        )}
      </PageScroll>
      <OwnRestDial
        visible={restOpen}
        onClose={() => setRestOpen(false)}
        own={exercise.rest_seconds}
        fallback={settings.default_rest_seconds}
        onChange={(rest_seconds) => updateExercise(db, exercise.id, { rest_seconds })}
      />
      {confirmSheet}
    </Page>
  );
}

/** The picture starts this far over the exercise's name, which stands on it: a name of two lines puts it further down. */
const OVER = 6;
/** The name and what's under it, on a line each. */
const NAMED = 64;

/** How it's done: its name, and our lifter doing it with what was last on the bar. */
function Done({ exercise, sessions, unit }: { exercise: Exercise; sessions: StatSession[]; unit: Unit }) {
  const paper = usePaper();
  const c = useColors();
  const { width } = useWindowDimensions();
  const { heading, tall, bottom } = usePage();
  const { name, muscle, equipment, kind } = exercise;
  const clip = exerciseClip(name);
  const worked = useMemo(() => exerciseMuscles(name, muscle), [name, muscle]);
  // Cardio is for no muscle, and work for the whole body for every one.
  const works = worked.length > 0 ? worked.map((w) => w.muscle) : muscle === 'full_body' ? [muscle] : [];
  const lifter = useMemo(() => ({ name, muscle }), [name, muscle]);
  const last = sessions[0]?.sets;
  const plates = useMemo(() => {
    const lift = { name, equipment };
    const heaviest = Math.max(0, ...(last ?? []).map((s) => (s.tag === 'warmup' ? 0 : (s.weight_kg ?? 0))));
    if (heaviest > 0) return platesShown(lift, toDisplayWeight(heaviest, unit), unit);
    // Never done: enough to look like a set of it.
    if (!isOlympic(lift)) return [];
    return unit === 'kg' ? platesOn(lift) : platesOn(lift).length > 1 ? [25, 10] : [45];
  }, [name, equipment, last, unit]);
  const height = pictureHeight(width, tall - (heading - OVER) - Math.max(bottom, EDGE));

  return (
    <>
      <PageHeading title={withoutEquipment(name)} style={styles.named}>
        <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, { color: paper.dim }]}>
          {howOf({ name, equipment })}
          {works.length === 0
            ? kindLabel[kind] !== equipmentLabel[equipment] && ` · ${kindLabel[kind]}`
            : works.map((worksOn, i) => (
                <Text key={worksOn} style={i === 0 && [words.strong, { color: c.accent }]}>
                  {i === 0 ? <Text style={[styles.plain, { color: paper.dim }]}> · </Text> : ', '}
                  {muscleLabel[worksOn]}
                </Text>
              ))}
        </Text>
      </PageHeading>
      {clip ? (
        <View style={styles.picture}>
          <HowTo exercise={lifter} clip={clip} cues={exerciseCues(name)} plates={plates} unit={unit} height={height} />
        </View>
      ) : (
        works.length > 0 && <WorkedBody name={name} muscle={muscle} />
      )}
    </>
  );
}

/** Nothing's been done of it yet. */
function None() {
  const paper = usePaper();
  return <Text style={[words.text, styles.none, { color: paper.dim }]}>No workouts</Text>;
}

const styles = StyleSheet.create({
  // Over the picture, and no part of it.
  named: { zIndex: 1, pointerEvents: 'none' },
  plain: { fontWeight: '400' },
  picture: { marginTop: -(NAMED + OVER) },
  none: { marginTop: 56, paddingHorizontal: EDGE },
});
