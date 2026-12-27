import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { SessionRow } from '@/components/exercise/history';
import { usePaper } from '@/components/one/paper';
import { Page, PageHeading, usePage, usePageScroll } from '@/components/page/page';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { getExercise, getExerciseHistory } from '@/db/exercises';
import type { ExerciseKind, Unit } from '@/db/types';
import { useQuery, useSettings, workoutTables } from '@/db/use-query';
import { recordSessions, type StatSession } from '@/lib/exercise-stats';

const TITLE = 'All Sessions';

/** Every workout with the exercise, newest first, each opening its workout. */
export default function ExerciseSessions() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const exercise = useQuery((db) => getExercise(db, id), [id]);
  const history = useQuery((db) => getExerciseHistory(db, id), [id], { tables: workoutTables });
  const settings = useSettings();
  const sessions = useMemo(() => history?.map((s) => ({ ...s, at: s.ended_at })), [history]);

  return (
    <Page title={TITLE}>
      {exercise && sessions && settings && (
        <Rows name={exercise.name} kind={exercise.kind} unit={exercise.unit ?? settings.unit} sessions={sessions} />
      )}
    </Page>
  );
}

type Props = { name: string; kind: ExerciseKind; unit: Unit; sessions: StatSession[] };

function Rows({ name, kind, unit, sessions }: Props) {
  const paper = usePaper();
  const { heading, end } = usePage();
  const onScroll = usePageScroll();
  const records = useMemo(() => recordSessions(sessions, kind), [sessions, kind]);
  return (
    <Animated.FlatList
      data={sessions}
      keyExtractor={(s) => s.workout_id}
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={{ paddingTop: heading, paddingBottom: end }}
      ListHeaderComponent={
        <PageHeading title={TITLE} style={styles.heading}>
          <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, { color: paper.dim }]}>
            {name}
          </Text>
        </PageHeading>
      }
      renderItem={({ item }) => (
        <View style={styles.row}>
          <SessionRow session={item} kind={kind} unit={unit} record={records.has(item.workout_id)} />
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  heading: { marginBottom: 14 },
  row: { paddingHorizontal: EDGE },
});
