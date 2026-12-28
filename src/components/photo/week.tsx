import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FormSwitch } from '@/components/form';
import { usePaper } from '@/components/one/paper';
import { PageHeading } from '@/components/page/page';
import { Lifter } from '@/components/table/lifter';
import { EDGE, words } from '@/components/tabs/parts';
import { useAccentId, useColors } from '@/constants/theme';
import type { PastedProgram } from '@/lib/ai-protocol';
import { weekdayName } from '@/lib/days';
import { withoutEquipment } from '@/lib/labels';
import { missingIn, type FoundExercise } from '@/lib/photo-found';
import { FIGURE } from '@/lib/table/lifter';

/** Exercises named under a workout. */
const NAMED = 3;

type Props = {
  program: PastedProgram;
  workouts: FoundExercise[][];
  /** Which workout each weekday has; what's written, or the workouts spread over the week. */
  days: PastedProgram['week'];
  schedule: boolean;
  onSchedule: (on: boolean) => void;
  onOpen: (workout: number) => void;
};

/** A photo with several workouts: each with its first exercises and its days, and whether they become the week. */
export function FoundWeek({ program, workouts, days, schedule, onSchedule, onOpen }: Props) {
  const paper = usePaper();
  const c = useColors();
  const accent = useAccentId();
  const shown = schedule || program.week.length > 0;
  return (
    <View>
      <PageHeading title={program.name}>
        {program.more && (
          <Text style={[words.text, styles.under, { color: paper.dim }]}>First {program.workouts.length} workouts</Text>
        )}
      </PageHeading>
      <View style={styles.list}>
        {program.workouts.map((workout, w) => {
          const exercises = workouts[w];
          const missing = missingIn(exercises);
          const first = exercises.find((e) => e.exercise)?.exercise;
          const list = exercises
            .slice(0, NAMED)
            .map((e) => (e.exercise ? withoutEquipment(e.exercise.name) : e.read.line))
            .join(', ');
          const on = days.filter((d) => d.workout === w).map((d) => weekdayName(d.weekday));
          return (
            <Pressable
              key={w}
              accessibilityRole="button"
              onPress={() => onOpen(w)}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}>
              <View style={styles.picture}>
                {first && (
                  <Lifter
                    exercise={first}
                    dark={paper.dark}
                    accent={accent}
                    ready={false}
                    reps={0}
                    style={styles.lifter}
                  />
                )}
              </View>
              <View style={styles.words}>
                <Text numberOfLines={1} style={[styles.title, { color: paper.ink }]}>
                  {workout.name}
                </Text>
                <Text numberOfLines={2} style={[words.text, { color: paper.dim }]}>
                  {list}
                </Text>
                {missing > 0 && (
                  <Text style={[words.text, { color: c.accent }]}>
                    Choose {missing} {missing === 1 ? 'Exercise' : 'Exercises'}
                  </Text>
                )}
              </View>
              {shown && on.length > 0 && (
                <Text style={[words.text, words.strong, styles.day, { color: paper.ink }]}>{on.join('\n')}</Text>
              )}
            </Pressable>
          );
        })}
        <View style={styles.schedule}>
          <FormSwitch label="Use as Weekly Schedule" value={schedule} onChange={onSchedule} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  under: { marginTop: 4 },
  list: { marginTop: 18, paddingHorizontal: EDGE, gap: 14 },
  row: { minHeight: 104, flexDirection: 'row', alignItems: 'center', gap: 12 },
  picture: { width: 108, height: 104, marginLeft: -12, overflow: 'hidden' },
  lifter: { position: 'absolute', left: (108 - FIGURE.width) / 2, top: (104 - FIGURE.height) / 2 },
  words: { flex: 1, gap: 2 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.6 },
  day: { textAlign: 'right' },
  schedule: { marginTop: 12 },
});
