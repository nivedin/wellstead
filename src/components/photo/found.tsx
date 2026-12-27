import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { usePaper } from '@/components/one/paper';
import { PageHeading } from '@/components/page/page';
import { Lifter } from '@/components/table/lifter';
import { EDGE, words } from '@/components/tabs/parts';
import { useAccentId, useColors } from '@/constants/theme';
import { getPreviousSets } from '@/db/workouts';
import type { Exercise, Unit } from '@/db/types';
import { useQuery } from '@/db/use-query';
import { checkNote, dose } from '@/lib/copied-text';
import { withoutEquipment } from '@/lib/labels';
import { fadeIn } from '@/lib/motion';
import type { Photo } from '@/lib/photo';
import { doubtWords, sharedRest, type FoundExercise } from '@/lib/photo-found';
import type { PhotoWorkout } from '@/lib/photo-protocol';
import { FIGURE } from '@/lib/table/lifter';
import { formatDuration, formatWeight } from '@/lib/units';

import { PhotoCrop } from './lit-photo';
import { Pill } from './pill';

type Props = {
  photo: Photo;
  /** As it was read, before anything was settled. */
  workout: PhotoWorkout;
  exercises: FoundExercise[];
  library: Exercise[];
  unit: Unit;
  /** Whether each doubt is read the other way. */
  other: boolean[];
  onOther: (exercise: number, other: boolean) => void;
  onChoose: (exercise: number) => void;
};

/** A workout read off a photo: its name, its rest, and each exercise with the lifter doing it and what's written. */
export function FoundWorkout({ photo, workout, exercises, library, unit, other, onOther, onChoose }: Props) {
  const paper = usePaper();
  const rest = sharedRest(exercises);
  const last = useLastWeights(exercises);
  return (
    <View>
      <PageHeading title={workout.name}>
        {rest !== null && (
          <Text style={[words.text, styles.rests, { color: paper.dim }]}>{formatDuration(rest)} rests</Text>
        )}
      </PageHeading>
      <View style={styles.list}>
        {exercises.map(({ read, exercise }, i) => {
          const doubt = workout.exercises[i].unsure;
          const either = doubt && doubtWords(workout.exercises[i], library, unit);
          const box = doubt?.box ?? workout.exercises[i].box;
          const group = read.superset;
          const joins = {
            above: group !== null && exercises[i - 1]?.read.superset === group,
            below: group !== null && exercises[i + 1]?.read.superset === group,
          };
          return (
            <View key={i}>
              <Row
                read={read}
                exercise={exercise}
                unit={unit}
                last={exercise ? (last?.get(exercise.id) ?? null) : null}
                rest={rest === null ? read.rest_seconds : null}
                joins={joins}
                onPress={() => onChoose(i)}
              />
              {either && (
                <Animated.View entering={fadeIn(200)} accessibilityRole="radiogroup" style={styles.doubt}>
                  {box && <PhotoCrop photo={photo} box={box} width={128} height={48} />}
                  {either.map((word, j) => (
                    <Pill
                      key={j}
                      title={word}
                      selected={other[i] === (j === 1)}
                      onPress={() => onOther(i, j === 1)}
                      style={styles.either}
                    />
                  ))}
                </Animated.View>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

type RowProps = FoundExercise & {
  unit: Unit;
  /** What was lifted last time, in kg. */
  last: number | null;
  rest: number | null;
  joins: { above: boolean; below: boolean };
  onPress: () => void;
};

function Row({ read, exercise, unit, last, rest, joins, onPress }: RowProps) {
  const paper = usePaper();
  const c = useColors();
  const accent = useAccentId();
  const written = read.sets.find((s) => s.tag !== 'warmup')?.weight_kg ?? null;
  const weight = exercise?.kind === 'weight_reps' ? (written ?? last) : null;
  const check = read.unsure ? null : checkNote(read);
  const warmups = read.sets.filter((s) => s.tag === 'warmup').length;
  const sub = exercise
    ? [
        weight !== null && `${formatWeight(weight, unit)} ${unit}`,
        warmups > 0 && `${warmups} warm-up${warmups > 1 ? 's' : ''}`,
        rest !== null && `${formatDuration(rest)} rest`,
        read.note,
      ]
        .filter(Boolean)
        .join(' · ')
    : `“${read.line}”`;
  const joined = joins.above || joins.below;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        exercise ? exercise.name : 'Choose Exercise',
        dose(read, exercise, unit, false),
        sub,
        check,
        joined && 'Superset',
      ]
        .filter(Boolean)
        .join(', ')}
      accessibilityHint={exercise ? 'Changes the exercise' : undefined}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}>
      <View style={styles.picture}>
        {exercise && (
          <Lifter exercise={exercise} dark={paper.dark} accent={accent} ready={false} reps={0} style={styles.lifter} />
        )}
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              experimental_backgroundImage: `linear-gradient(${paper.page}, ${paper.page}00 14%, ${paper.page}00 76%, ${paper.page})`,
            },
          ]}
        />
      </View>
      {/* Over the picture, whose edges fade. */}
      {joined && (
        <View
          style={[
            styles.joint,
            { borderColor: paper.dim },
            joins.above ? styles.joinsAbove : styles.jointTop,
            joins.below ? styles.joinsBelow : styles.jointBottom,
          ]}
        />
      )}
      <View style={styles.words}>
        <Text numberOfLines={2} style={[words.text, words.strong, { color: exercise ? paper.ink : c.accent }]}>
          {exercise ? withoutEquipment(exercise.name) : 'Choose Exercise'}
        </Text>
        {sub !== '' && (
          <Text numberOfLines={2} style={[words.text, { color: paper.dim }]}>
            {sub}
          </Text>
        )}
        {check && <Text style={[words.text, { color: c.accent }]}>{check}</Text>}
      </View>
      <Text maxFontSizeMultiplier={1.4} style={[styles.dose, { color: paper.ink }]}>
        {dose(read, exercise, unit, false)}
      </Text>
    </Pressable>
  );
}

/** What each exercise was last done with, in kg: what its sets start at when the photo says no weight. */
function useLastWeights(exercises: FoundExercise[]) {
  const ids = [...new Set(exercises.flatMap((e) => (e.exercise ? [e.exercise.id] : [])))];
  return useQuery(
    async (db) => {
      const weights = new Map<string, number | null>();
      for (const id of ids) {
        const sets = await getPreviousSets(db, id, null);
        weights.set(id, sets.find((s) => s.tag !== 'warmup')?.weight_kg ?? null);
      }
      return weights;
    },
    [ids.join()],
    { tables: ['workout_set'], keep: true },
  );
}

const PICTURE = { width: 96, height: 80 };
/** Between the exercises. */
const GAP = 10;

const styles = StyleSheet.create({
  rests: { marginTop: 4 },
  list: { marginTop: 18, paddingHorizontal: EDGE, gap: GAP },
  row: { minHeight: 80, flexDirection: 'row', alignItems: 'center', gap: 12 },
  picture: { ...PICTURE, marginLeft: -12, overflow: 'hidden' },
  lifter: { position: 'absolute', left: (PICTURE.width - FIGURE.width) / 2, top: (PICTURE.height - FIGURE.height) / 2 },
  words: { flex: 1 },
  dose: { fontSize: 22, fontWeight: '700', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  /** A line down the page's edge beside the exercises of a superset. */
  joint: { position: 'absolute', left: -10, width: 8, borderLeftWidth: 2 },
  jointTop: { top: 16, borderTopWidth: 2, borderTopLeftRadius: 6 },
  joinsAbove: { top: -GAP / 2 },
  jointBottom: { bottom: 16, borderBottomWidth: 2, borderBottomLeftRadius: 6 },
  joinsBelow: { bottom: -GAP / 2 },
  doubt: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6, marginBottom: 10 },
  either: { flexGrow: 1, flexBasis: 92 },
});
