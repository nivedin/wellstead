import { router, Stack, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { ExerciseBody } from '@/components/body/exercise-body';
import { ExerciseDemo } from '@/components/body/exercise-demo';
import { useConfirm } from '@/components/confirm';
import { ExerciseIntro } from '@/components/exercise/exercise-intro';
import { AllTimeSection, HistorySection } from '@/components/exercise/history-section';
import { ProgressSection } from '@/components/exercise/progress-section';
import { BestsSection, RepRecordsSection } from '@/components/exercise/records-section';
import { Icon } from '@/components/icon';
import { Menu } from '@/components/menu';
import { headerIcon } from '@/components/tap-target';
import { unitAction } from '@/components/unit-action';
import { useWorkoutBarPadding, WorkoutBar } from '@/components/workout-bar';
import { OwnRestDial, restTitle } from '@/components/rest-dial';
import { spacing, useColors } from '@/constants/theme';
import { listBodyWeight } from '@/db/body-weight';
import { deleteExercise, getExercise, getExerciseHistory, mergeExercise, updateExercise } from '@/db/exercises';
import { useQuery, useSettings } from '@/db/use-query';
import { exerciseClip } from '@/lib/exercise-clips';
import { exerciseCues } from '@/lib/exercise-cues';
import { pickExercises } from '@/lib/exercise-pick';
import { allTime, bodyWeightRatio, exerciseBests, recordSessions, repRecords } from '@/lib/exercise-stats';
import { equipmentLabel, kindLabel } from '@/lib/labels';
import { exerciseMuscles } from '@/lib/muscle-progress';
import { useSheetParams } from '@/lib/sheet-route';

export default function ExerciseDetail() {
  const db = useSQLiteContext();
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  // Opened over the workout on iOS: what it opens comes up over it too, and so does the kept exercise on merging.
  const sheet = useSheetParams();
  const exercise = useQuery((db) => getExercise(db, id), [id]);
  const history = useQuery((db) => getExerciseHistory(db, id), [id]);
  const settings = useSettings();
  const [confirm, confirmSheet] = useConfirm();
  const weighIns = useQuery((db) => listBodyWeight(db), []);
  const [restOpen, setRestOpen] = useState(false);
  const worked = useMemo(() => (exercise ? exerciseMuscles(exercise.name, exercise.muscle) : []), [exercise]);
  const barPadding = useWorkoutBarPadding();
  // The name shows in the bar once its heading has scrolled under it.
  const nameBottom = useRef(Infinity);
  const [titled, setTitled] = useState(false);
  // The clip plays only while its page is in front and the clip is on screen.
  const focused = useIsFocused();
  const [heroShown, setHeroShown] = useState(true);
  const [now] = useState(Date.now);

  const stats = useMemo(() => {
    if (!exercise || !history) return null;
    const sessions = history.map((s) => ({ ...s, at: s.ended_at }));
    return {
      sessions,
      bests: exerciseBests(sessions, exercise.kind, now),
      reps: exercise.kind === 'weight_reps' ? repRecords(sessions, now) : [],
      ratio: exercise.kind === 'weight_reps' && weighIns ? bodyWeightRatio(sessions, weighIns, now) : null,
      records: recordSessions(sessions, exercise.kind),
      totals: allTime(sessions, now),
    };
  }, [exercise, history, weighIns, now]);

  // No such exercise: nothing to show.
  const gone = exercise === null;
  useEffect(() => {
    if (gone && router.canGoBack()) router.back();
  }, [gone]);

  if (!exercise || !history || !settings || !stats) return null;
  const unit = exercise.unit ?? settings.unit;
  const clip = exerciseClip(exercise.name);

  return (
    <View style={styles.page}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        scrollEventThrottle={32}
        onScroll={(e) => {
          const { contentOffset, contentInset } = e.nativeEvent;
          const scrolled = contentOffset.y + contentInset.top;
          const under = scrolled > nameBottom.current;
          if (under !== titled) setTitled(under);
          const shown = scrolled < BODY_HEIGHT;
          if (shown !== heroShown) setHeroShown(shown);
        }}
        contentContainerStyle={{ paddingBottom: spacing.xl + barPadding }}>
        <Stack.Screen
          options={{
            title: exercise.name,
            headerTitle: titled ? exercise.name : '',
            headerLargeTitleEnabled: false,
            headerRight: () => (
              <Menu
                title={exercise.name}
                label="Options"
                actions={[
                  {
                    title: 'Rest Timer',
                    icon: { ios: 'timer', android: 'timer' },
                    value: restTitle(exercise.rest_seconds ?? settings.default_rest_seconds),
                    onPress: () => setRestOpen(true),
                  },
                  exercise.kind !== 'duration' &&
                    unitAction(exercise.unit, settings.unit, (unit) => updateExercise(db, exercise.id, { unit })),
                  exercise.is_custom === 1 && {
                    title: 'Edit Exercise',
                    icon: { ios: 'pencil', android: 'edit' },
                    onPress: () => router.push({ pathname: '/exercise-new', params: { id: exercise.id } }),
                  },
                  exercise.is_custom === 1 && {
                    title: 'Merge Into…',
                    icon: { ios: 'arrow.triangle.merge', android: 'merge' },
                    onPress: () =>
                      pickExercises(
                        async ([keptId]) => {
                          if (!keptId) return;
                          await mergeExercise(db, exercise.id, keptId);
                          // Back from the kept exercise mustn't land on the one that's gone.
                          router.replace({ pathname: '/exercise/[id]', params: { id: keptId, ...sheet } });
                        },
                        { merging: exercise },
                      ),
                  },
                  exercise.is_custom === 1 && {
                    title: 'Delete Exercise',
                    icon: { ios: 'trash', android: 'delete' },
                    destructive: true,
                    onPress: async () => {
                      const title = `Delete “${exercise.name}”?`;
                      if (!(await confirm({ title, action: 'Delete Exercise' }))) return;
                      await deleteExercise(db, exercise.id);
                      router.back();
                    },
                  },
                ]}>
                <View style={headerIcon}>
                  <Icon ios="ellipsis.circle" android="more_vert" color={c.accent} />
                </View>
              </Menu>
            ),
          }}
        />

        {clip ? (
          <ExerciseDemo
            clip={clip}
            worked={worked}
            height={BODY_HEIGHT}
            active={focused && heroShown}
            label={`${exercise.name}, one rep, looping`}
          />
        ) : (
          worked.length > 0 && <ExerciseBody worked={worked} height={BODY_HEIGHT} />
        )}

        <View style={styles.content}>
          <View
            onLayout={(e) => {
              const { y } = e.nativeEvent.layout;
              // Its heading is the first line, about 34 points.
              nameBottom.current = y + 34;
            }}>
            <ExerciseIntro
              name={exercise.name}
              worked={worked}
              cues={exerciseCues(exercise.name)}
              detail={[...new Set([equipmentLabel[exercise.equipment], kindLabel[exercise.kind]])].join(' · ')}
            />
          </View>

          {stats.sessions.length === 0 ? (
            <Text style={[styles.empty, { color: c.textSecondary }]}>No workouts</Text>
          ) : (
            <>
              <ProgressSection kind={exercise.kind} sessions={stats.sessions} unit={unit} />
              <BestsSection bests={stats.bests} ratio={stats.ratio} kind={exercise.kind} unit={unit} />
              <RepRecordsSection records={stats.reps} unit={unit} />
              <HistorySection
                exerciseId={exercise.id}
                sessions={stats.sessions}
                records={stats.records}
                kind={exercise.kind}
                unit={unit}
              />
              {stats.totals && <AllTimeSection totals={stats.totals} kind={exercise.kind} unit={unit} />}
            </>
          )}
        </View>
        <OwnRestDial
          visible={restOpen}
          onClose={() => setRestOpen(false)}
          own={exercise.rest_seconds}
          fallback={settings.default_rest_seconds}
          onChange={(rest_seconds) => updateExercise(db, exercise.id, { rest_seconds })}
        />
        {confirmSheet}
      </ScrollView>
      {/* Pushed over the workout or the tabs, this page covers their rest bar, so it has its own. */}
      <WorkoutBar />
    </View>
  );
}

const BODY_HEIGHT = 400;

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 18, gap: 40 },
  empty: { fontSize: 15, textAlign: 'center' },
});
