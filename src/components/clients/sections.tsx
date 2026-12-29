import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useRowTo } from '@/components/glide/to-page';
import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { BestRow } from '@/components/page/best-row';
import { HEADING_SCALE, Meter, Section, useLines, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import type { Lift } from '@/db/lifts';
import type { TemplateSummary } from '@/db/templates';
import type { Unit } from '@/db/types';
import { useDb } from '@/db/use-db';
import { recentDay } from '@/lib/days';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { inBrackets, muscleLabel, namesWithoutEquipment, withoutEquipment } from '@/lib/labels';
import { roundSets, type MuscleProgress } from '@/lib/muscle-progress';
import { ofClient } from '@/lib/of-client';
import { setChange } from '@/lib/set-change';
import { formatSetWithUnit } from '@/lib/set-format';

type WorkoutsProps = {
  templates: TemplateSummary[];
  lastDone: Map<string, number>;
  today: number;
  onOpen: (template: TemplateSummary) => void;
  onAdd: () => void;
};

/** What there is for a client to do, what's in each, and when it was last done. */
export function Workouts({ templates, lastDone, today, onOpen, onAdd }: WorkoutsProps) {
  const c = useColors();
  const paper = usePaper();
  const lines = useLines();
  return (
    <Section wide title="Workouts">
      <View style={styles.rows}>
        {templates.map((template) => {
          const done = lastDone.get(template.id);
          const last = done === undefined ? undefined : recentDay(done, today);
          return (
            <Pressable
              key={template.id}
              accessibilityRole="button"
              accessibilityLabel={[template.name, last].filter(Boolean).join(', ')}
              onPress={() => onOpen(template)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <View style={styles.said}>
                <Text maxFontSizeMultiplier={HEADING_SCALE} style={[styles.name, { color: paper.ink }]}>
                  {template.name}
                </Text>
                {template.exercise_names && (
                  <Text
                    numberOfLines={lines}
                    maxFontSizeMultiplier={HEADING_SCALE}
                    style={[words.small, { color: paper.dim }]}>
                    {namesWithoutEquipment(template.exercise_names)}
                  </Text>
                )}
              </View>
              {last && (
                <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.small, { color: paper.dim }]}>
                  {last}
                </Text>
              )}
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          onPress={onAdd}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <Icon ios="plus" android="add" size={19} weight="semibold" color={c.accent} />
          <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, words.strong, { color: c.accent }]}>
            Add Workouts
          </Text>
        </Pressable>
      </View>
    </Section>
  );
}

/** The lifts that stand there till there are some. */
const USUAL = ['Squat', 'Bench Press', 'Deadlift'];

/** Their main lifts: the last best set of each, and what's more in it than in the first of so many weeks. */
export function Lifts({ lifts, unit, weeks }: { lifts: Lift[]; unit: Unit; weeks: number }) {
  return (
    <Section wide title="Lifts" detail={`${weeks} weeks`}>
      <View style={styles.rows}>
        {lifts.length === 0 && USUAL.map((name) => <BestRow key={name} name={name} figure="–" waits />)}
        {lifts.map((lift) => (
          <LiftRow key={lift.exercise_id} lift={lift} unit={lift.unit ?? unit} />
        ))}
      </View>
    </Section>
  );
}

function LiftRow({ lift: { exercise_id: id, name, sessions, newBest }, unit }: { lift: Lift; unit: Unit }) {
  const db = useDb();
  const c = useColors();
  const { as, open } = useRowTo(`lift ${id}`);
  const [first, last] = [sessions[0], sessions[sessions.length - 1]].map((s) => ({ ...s, seconds: null }));
  const change = setChange(last, first, 'weight_reps', unit);
  const title = withoutEquipment(name);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => open({ pathname: '/exercise/[id]', params: { id, ...ofClient(db) } }, title)}
      style={({ pressed }) => pressed && styles.pressed}>
      <BestRow
        name={title}
        as={as}
        under={inBrackets(name) ?? undefined}
        record={newBest}
        figure={formatSetWithUnit(last, 'weight_reps', unit)}>
        {change.better !== null && (
          <Text style={change.better && [words.strong, { color: c.accent }]}>{change.text}</Text>
        )}
      </BestRow>
    </Pressable>
  );
}

/** How many muscles stand there till one's been trained. */
const UNTRAINED = 4;

/** What this week's sets trained, the most of it first. */
export function Sets({ muscles }: { muscles: MuscleProgress[] }) {
  const paper = usePaper();
  const trained = muscles.filter((m) => m.sets > 0).sort((a, b) => b.sets - a.sets);
  const waits = trained.length === 0;
  return (
    <Section wide title="This Week" detail="Sets">
      <View style={styles.rows}>
        {(waits ? muscles.slice(0, UNTRAINED) : trained).map(({ muscle, sets }) => (
          <View
            key={muscle}
            accessible
            accessibilityLabel={`${muscleLabel[muscle]}, ${roundSets(sets)} ${sets === 1 ? 'set' : 'sets'}`}
            style={styles.sets}>
            <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.text, styles.muscle, { color: waits ? paper.faint : paper.ink }]}>
              {muscleLabel[muscle]}
            </Text>
            <View style={styles.along}>
              <Meter share={waits ? 0 : sets / trained[0].sets} quiet />
            </View>
            <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.text, words.strong, styles.count, { color: waits ? paper.faint : paper.ink }]}>
              {roundSets(sets)}
            </Text>
          </View>
        ))}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  rows: { marginTop: -7 },
  pressed: { opacity: 0.55 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  said: { flex: 1, gap: 1 },
  name: { fontSize: 19, lineHeight: 25, fontWeight: '700', letterSpacing: -0.45 },
  sets: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
  muscle: { width: 104 },
  along: { flex: 1 },
  count: { minWidth: 44, textAlign: 'right' },
});
