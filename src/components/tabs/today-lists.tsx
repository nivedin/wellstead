import type { Href } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Glides } from '@/components/glide/glide';
import { useRowTo } from '@/components/glide/to-page';
import { useToProfile } from '@/components/glide/to-profile';
import { usePaper } from '@/components/one/paper';
import { useColors } from '@/constants/theme';
import type { TemplateSummary } from '@/db/templates';
import { useDb } from '@/db/use-db';
import { addDays, weekdayName } from '@/lib/days';
import { muscleLabel, withoutEquipment } from '@/lib/labels';
import { ofClient } from '@/lib/of-client';
import { unlit } from '@/lib/tabs/stance';
import type { TodayMore } from '@/lib/use-today';

import { EDGE, Meter, PR, Row, Section, useLines, words } from './parts';
import { PrintView } from './print';

/** An exercise's page, for whoever this one's about. */
function useExercisePage() {
  const db = useDb();
  return (id: string): Href => ({ pathname: '/exercise/[id]', params: { id, ...ofClient(db) } });
}

type Props = {
  more: TodayMore;
  today: number;
  /** Opens a template's sheet, to start it from there. */
  onTemplate: (template: TemplateSummary) => void;
  onEmpty: () => void;
};

/** What Today shows under its first screen, in the order its state gives. */
export function TodayLists({ more, today, onTemplate, onEmpty }: Props) {
  return more.sections.map((section) => {
    switch (section) {
      case 'plan':
        return <Plan key={section} plan={more.plan!} />;
      case 'since':
        return <Since key={section} since={more.since!} />;
      case 'next':
        return <Next key={section} next={more.next!} today={today} onTemplate={onTemplate} />;
      case 'recovery':
        return <Recovery key={section} recovery={more.recovery!} />;
      case 'bests':
        return <Bests key={section} bests={more.bests!} />;
      case 'others':
        return <Others key={section} others={more.others!} onTemplate={onTemplate} onEmpty={onEmpty} />;
    }
  });
}

/** Someone doing an exercise, at the right of its row. */
const LIFTER = 132;

function Plan({ plan }: { plan: NonNullable<TodayMore['plan']> }) {
  const paper = usePaper();
  return (
    <Section title={'Today\u2019s Plan'} detail={plan.sets}>
      {plan.rows.map((row) => (
        <Planned key={row.key} row={row} />
      ))}
      {plan.equipment && <Text style={[words.text, styles.gear, { color: paper.dim }]}>{plan.equipment}</Text>}
    </Section>
  );
}

function Planned({ row }: { row: NonNullable<TodayMore['plan']>['rows'][number] }) {
  const exercisePage = useExercisePage();
  const c = useColors();
  const paper = usePaper();
  const lines = useLines();
  const { as, open } = useRowTo(`plan ${row.key}`);
  const name = withoutEquipment(row.name);
  const lit = { color: c.accent, fontWeight: '600' } as const;
  return (
    <Row
      label={[name, row.done && 'Done', row.now, row.ask, row.gain, row.last].filter(Boolean).join(', ')}
      onPress={() => open(exercisePage(row.id), name)}
      style={styles.lift}>
      <PrintView
        print={{ of: 'lifter', name: row.name, muscle: row.muscle }}
        width={LIFTER}
        style={[styles.lifter, row.done && styles.was]}
      />
      <View style={styles.beside}>
        <View style={styles.named}>
          {row.done && <Icon ios="checkmark" android="check" size={15} weight="bold" color={paper.ink} />}
          <Glides as={as} style={styles.shrink}>
            <Text numberOfLines={lines} style={[words.text, words.strong, { color: paper.ink }]}>
              {name}
            </Text>
          </Glides>
        </View>
        {(row.now ?? row.ask) !== null && (
          <Text numberOfLines={lines} style={[words.text, { color: paper.ink }]}>
            {row.now && <Text style={lit}>{row.now}</Text>}
            {row.now && row.ask && '  '}
            {row.ask}
            {row.gain && <Text style={lit}>{`  ${row.gain}`}</Text>}
          </Text>
        )}
        <Text numberOfLines={lines} style={[words.text, { color: paper.dim }]}>
          {row.last}
        </Text>
      </View>
    </Row>
  );
}

function Since({ since }: { since: NonNullable<TodayMore['since']> }) {
  return (
    <Section title="Since Last Time" detail={since.day}>
      {since.rows.map((row) => (
        <Gained key={row.exercise_id} row={row} />
      ))}
    </Section>
  );
}

function Gained({ row }: { row: NonNullable<TodayMore['since']>['rows'][number] }) {
  const exercisePage = useExercisePage();
  const c = useColors();
  const paper = usePaper();
  const lines = useLines();
  const { as, open } = useRowTo(`since ${row.exercise_id}`);
  return (
    <Row
      label={`${row.name}, ${row.set}, ${row.gain}`}
      onPress={() => open(exercisePage(row.exercise_id), withoutEquipment(row.name))}
      style={styles.short}>
      <View style={styles.line}>
        <Glides as={as} style={styles.shrink}>
          <Text numberOfLines={lines} style={[words.text, { color: paper.ink }]}>
            {row.name}
          </Text>
        </Glides>
        <View style={styles.end}>
          <Text style={[words.text, { color: paper.ink }]}>{row.set}</Text>
          <Text style={[words.text, words.strong, styles.gain, { color: c.accent }]}>{row.gain}</Text>
        </View>
      </View>
    </Row>
  );
}

function Next({ next, today, onTemplate }: { next: NonNullable<TodayMore['next']>; today: number; onTemplate: Props['onTemplate'] }) {
  const paper = usePaper();
  const lines = useLines();
  return (
    <Section title="Next Up">
      {next.map(({ day, name, muscles, template }) => {
        const when = day === undefined ? undefined : day === addDays(today, 1) ? 'Tomorrow' : weekdayName(new Date(day).getDay(), 'long');
        return (
          <Row
            key={day ?? name}
            label={[when, name, muscles].filter(Boolean).join(', ')}
            onPress={template && (() => onTemplate(template))}>
            <View style={styles.line}>
              <Text numberOfLines={lines} style={[words.text, words.strong, styles.shrink, { color: paper.ink }]}>
                {name}
              </Text>
              {when && <Text style={[words.text, { color: paper.dim }]}>{when}</Text>}
            </View>
            {muscles !== '' && (
              <Text numberOfLines={lines} style={[words.text, { color: paper.dim }]}>
                {muscles}
              </Text>
            )}
          </Row>
        );
      })}
    </Section>
  );
}

function Recovery({ recovery }: { recovery: NonNullable<TodayMore['recovery']> }) {
  const paper = usePaper();
  const toProfile = useToProfile();
  return (
    <Section title="Recovery" onPress={toProfile}>
      {recovery.recovering.map(({ muscle, tiredness, ready }) => (
        <Row key={muscle} label={`${muscleLabel[muscle]}, ready ${ready.spoken}`} style={styles.cooling}>
          <View style={styles.line}>
            <Text style={[words.text, styles.shrink, { color: paper.ink }]}>{muscleLabel[muscle]}</Text>
            <Text style={[words.text, { color: paper.dim }]}>{ready.text}</Text>
          </View>
          <Meter share={Math.max(0.04, tiredness)} style={styles.cool} />
        </Row>
      ))}
      {recovery.ready.length > 0 && (
        <Row label={`Ready, ${recovery.ready.map((muscle) => muscleLabel[muscle]).join(', ')}`} style={styles.ready}>
          <Text style={[words.text, words.strong, { color: paper.ink }]}>Ready</Text>
          <Text style={[words.text, { color: paper.dim }]}>
            {recovery.ready.map((muscle) => muscleLabel[muscle]).join(', ')}
          </Text>
        </Row>
      )}
    </Section>
  );
}

function Bests({ bests }: { bests: NonNullable<TodayMore['bests']> }) {
  return (
    <Section title="New Bests" detail="This Week">
      {bests.map((best) => (
        <Best key={best.exercise_id} best={best} />
      ))}
    </Section>
  );
}

function Best({ best }: { best: NonNullable<TodayMore['bests']>[number] }) {
  const exercisePage = useExercisePage();
  const paper = usePaper();
  const lines = useLines();
  const { as, open } = useRowTo(`best ${best.exercise_id}`);
  return (
    <Row
      label={`${best.name}, ${best.day}, ${best.set}`}
      onPress={() => open(exercisePage(best.exercise_id), withoutEquipment(best.name))}>
      <View style={styles.line}>
        <Glides as={as} style={styles.shrink}>
          <Text numberOfLines={lines} style={[words.text, words.strong, { color: paper.ink }]}>
            {best.name}
          </Text>
        </Glides>
        <View style={styles.end}>
          <Text style={[words.text, words.strong, { color: paper.ink }]}>{best.set}</Text>
          <PR />
        </View>
      </View>
      <Text style={[words.text, { color: paper.dim }]}>{best.day}</Text>
    </Row>
  );
}

/** Someone who stands for a workout, and the room each has in the row. */
const FIGURE = 122;
const PLACE = 118;

function Others({ others, onTemplate, onEmpty }: { others: NonNullable<TodayMore['others']>; onTemplate: Props['onTemplate']; onEmpty: () => void }) {
  return (
    <Section title="Other Workouts">
      <FlatList
        horizontal
        data={others}
        keyExtractor={({ template }) => template.id}
        showsHorizontalScrollIndicator={false}
        initialNumToRender={4}
        windowSize={3}
        // Two rows of words can be taller than the row was when it was first laid out.
        removeClippedSubviews={false}
        style={styles.rail}
        contentContainerStyle={styles.team}
        renderItem={({ item: { template, stance, last } }) => (
          <Other name={template.name} detail={last} stance={stance} onPress={() => onTemplate(template)} />
        )}
        ListFooterComponent={<Other name="Empty" detail="Workout" stance={unlit} onPress={onEmpty} />}
      />
    </Section>
  );
}

function Other({ name, detail, stance, onPress }: { name: string; detail?: string; stance: typeof unlit; onPress: () => void }) {
  const paper = usePaper();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, detail].filter(Boolean).join(name === 'Empty' ? ' ' : ', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.other, pressed && styles.pressed]}>
      <PrintView print={{ of: 'line', ...stance }} width={FIGURE} style={styles.figure} />
      <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={[words.text, words.strong, { color: paper.ink }]}>
        {name}
      </Text>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={[words.small, { color: paper.dim }]}>
        {detail ?? ' '}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1 },
  line: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  end: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  short: { minHeight: 44 },
  gain: { minWidth: 64, textAlign: 'right' },
  lift: { minHeight: 106, paddingTop: 12, paddingBottom: 0 },
  // It stands out of its row, over the one before.
  lifter: { position: 'absolute', right: -10, top: -5 },
  was: { opacity: 0.42 },
  beside: { paddingRight: 122 },
  named: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  gear: { paddingTop: 14 },
  cooling: { minHeight: 52 },
  cool: { marginTop: 7 },
  ready: { paddingTop: 14 },
  rail: { marginHorizontal: -EDGE },
  team: { paddingHorizontal: 12, gap: 2 },
  other: { width: PLACE, paddingHorizontal: 8 },
  figure: { marginLeft: -10, marginBottom: -4 },
  pressed: { opacity: 0.55 },
});
